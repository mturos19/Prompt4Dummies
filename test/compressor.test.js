import { test } from "node:test";
import assert from "node:assert/strict";
import { compress, estimateTokens, savings } from "../lib/compressor.js";

const B = (s) => compress(s, { level: "balanced" });
const L = (s) => compress(s, { level: "light" });
const X = (s) => compress(s, { level: "aggressive" });

test("strips greeting, politeness, filler, emoji and sign-off", () => {
  assert.equal(
    B("hey chatgpt!! so basically i was wondering if you could pls help me write a python script that reads a csv file and stuff lol 😅 thanks in advance!!"),
    "Help me write a python script that reads a csv file",
  );
  assert.equal(
    B("Hi,\nCan you please explain what `useEffect` does in React? I hope this makes sense. Thanks!"),
    "Explain what `useEffect` does in React?",
  );
});

test("shortens wordy phrases", () => {
  assert.equal(
    B("In order to fix the bug, could you make sure that the function returns a value due to the fact that it is used elsewhere."),
    "To fix the bug, ensure the function returns a value because it is used elsewhere.",
  );
  assert.equal(B("Run it on a daily basis as soon as possible"), "Run it daily ASAP");
});

test("leaves meaning-bearing text alone", () => {
  const unchanged = [
    "What can you do?",
    "Hello world program in Python",
    "Write a note to say thank you to my team",
    "Is it possible to run Docker on Windows?",
    "Compute the derivative with respect to x",
    "Here's what I need you to do: summarize it.",
    "Dear diary, today was nice",
    "Let u = 5 and if u > 3 return u",
    "Tell me if you can run Python.",
    "The OK button is broken",
    "Use the so-called factory pattern",
    "Explain BC dates",
    "Give a toast that ends with cheers",
  ];
  for (const s of unchanged) assert.equal(B(s), s, `changed: ${s}`);
});

test("never touches code, quotes, URLs, emails or paths", () => {
  const s = 'Please fix "please keep this, thanks!" in src/app/main.js and C:\\Users\\me\\in order to.txt, see https://example.com/?q=in+order+to and mail a@b.co\n```js\nconst please = 1; // in order to\n```\nand `kindly()` too.';
  const out = B(s);
  for (const piece of ['"please keep this, thanks!"', "src/app/main.js", "C:\\Users\\me\\in", "https://example.com/?q=in+order+to", "a@b.co", "```js\nconst please = 1; // in order to\n```", "`kindly()`"]) {
    assert.ok(out.includes(piece), `lost: ${piece}\n${out}`);
  }
  assert.ok(out.startsWith("Fix "), out);
});

test("text-speak", () => {
  assert.equal(B("I need you to rewrite this w/o the intro bc it's too long, u know what i mean"), "Rewrite this without the intro because it's too long");
  assert.equal(B("Can u help me?"), "Help me?");
});

test("light level keeps filler and wordy phrases", () => {
  assert.equal(L("Hi! Could you please basically explain this in order to learn"), "Basically explain this in order to learn");
});

test("aggressive level drops articles but not variables", () => {
  assert.equal(X("Option a or b, choose the best one. The function is slow."), "Option a or b, choose best one. Function is slow.");
  assert.equal(X("I think the bug is really in the parser"), "Bug is in parser");
});

test("sign-offs only removed when they stand alone", () => {
  assert.equal(B("Fix the typo. Thanks!"), "Fix the typo.");
  assert.equal(B("Fix the typo, thank you so much"), "Fix the typo");
  assert.equal(B("Fix the typo\n\nBest regards,"), "Fix the typo");
  assert.equal(B("Thanks! Now summarize the text."), "Thanks! Now summarize the text.");
});

test("emoji stripping can be turned off", () => {
  assert.equal(compress("Make it pop 🎉", { stripEmoji: false }), "Make it pop 🎉");
  assert.equal(compress("Make it pop 🎉"), "Make it pop");
  assert.equal(compress("© 2024 Acme™ notice"), "© 2024 Acme™ notice");
});

test("never returns empty for non-empty input; empty for empty", () => {
  assert.equal(B("thanks!"), "thanks!");
  assert.equal(B("   "), "");
  assert.equal(B(""), "");
  assert.equal(compress(null), "");
});

test("preserves line structure and indentation", () => {
  const s = "Requirements:\n- fast\n- cheap\n\n    indented line\nlast";
  assert.equal(B(s), s);
});

test("idempotent and never adds tokens", () => {
  const samples = [
    "hey!! so basically can you pls write me a haiku about cats lol thx",
    "I was wondering if you could explain, in order to understand it better, how TCP works. Thanks in advance!",
    "Could you please make sure that the output is JSON? I hope this makes sense.",
    "ok so I need you to refactor this function, it is really really slow 🐢🐢",
  ];
  for (const s of samples) {
    for (const level of ["light", "balanced", "aggressive"]) {
      const once = compress(s, { level });
      assert.equal(compress(once, { level }), once, `not idempotent at ${level}: ${s}`);
      assert.ok(estimateTokens(once) <= estimateTokens(s), `grew at ${level}: ${s}`);
    }
  }
});

test("strips private-use marker characters from input", () => {
  assert.equal(B("Fix \uE0000\uE001 this"), "Fix 0 this");
});

test("token estimate is sane", () => {
  assert.equal(estimateTokens(""), 0);
  assert.equal(estimateTokens("hello world"), 2);
  assert.ok(estimateTokens("internationalization") >= 3);
  const s = savings("please please help", "help");
  assert.deepEqual(s, { before: 3, after: 1, saved: 2, pct: 67 });
});

test("question preambles are removed", () => {
  assert.equal(B("I have a quick question: how does DNS work?"), "How does DNS work?");
  assert.equal(B("My question is how does DNS work?"), "How does DNS work?");
  assert.equal(B("Here's my question. Why is the sky blue?"), "Why is the sky blue?");
  assert.equal(B("The question is about DNS"), "The question is about DNS"); // no colon, not a preamble... kept only if meaning
});

test("repeated sentences are removed (balanced and up)", () => {
  assert.equal(B("Keep the answer under 100 words. Use bullet points. Keep the answer under 100 words."), "Keep the answer under 100 words. Use bullet points.");
  assert.equal(L("Keep the answer under 100 words. Keep the answer under 100 words."), "Keep the answer under 100 words. Keep the answer under 100 words.");
  assert.equal(B("Say yes. Say yes."), "Say yes. Say yes."); // short repeats may be intentional
});

test("invisible characters are normalised", () => {
  assert.equal(B("Fix\u00A0the\u200B bug"), "Fix the bug");
});

test("max level strips markdown emphasis but not code", () => {
  assert.equal(X("Return **only** the JSON and `**kwargs`"), "Return only JSON and `**kwargs`");
});
