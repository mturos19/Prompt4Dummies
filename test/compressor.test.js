import { test } from "node:test";
import assert from "node:assert/strict";
import { compress, estimateTokens, savings } from "../lib/compressor.js";

const B = (s) => compress(s, { level: "balanced" });
const L = (s) => compress(s, { level: "light" });
const X = (s) => compress(s, { level: "aggressive" });

test("strips greeting, politeness, filler, emoji and sign-off", () => {
  assert.equal(
    B("hey chatgpt!! so basically i was wondering if you could pls help me write a python script that reads a csv file and stuff lol 😅 thanks in advance!!"),
    "Write a python script that reads a csv file",
  );
  assert.equal(
    B("Hi,\nCan you please explain what `useEffect` does in React? I hope this makes sense. Thanks!"),
    "Explain what `useEffect` does in React.",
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
    "Make me laugh.",
    "Help me with my essay.",
    "Tell me what you think it is.",
    "Show me how to do it.",
    "Say sorry to my mom in French.",
    "What kind of dog is best for a small flat?",
    "Is this diet good for me?",
    "List comprehension or a for loop?",
    "Write a story about a little dog.",
    "Can you swim in the Dead Sea?",
    "Could you be wrong about this?",
    "Would you rather be a cat or a dog?",
    "Will you remember this conversation?",
    "Show me the code for a linked list in C.",
  ];
  for (const s of unchanged) assert.equal(B(s), s, `changed: ${s}`);
  assert.equal(B("The following steps are required: install, run."), "These steps are required: install, run.");
});

test("request wrappers become direct instructions", () => {
  assert.equal(B("Is there any way that you could rewrite the following paragraph so that it sounds more professional?"), "Rewrite this paragraph so that it sounds more professional.");
  assert.equal(B("If you could give me an example that would be great."), "Give an example.");
  assert.equal(B("I would really appreciate it if you could make it shorter."), "Make it shorter.");
  assert.equal(B("Good morning! I am writing to ask if you could possibly help me come up with a name."), "Come up with a name.");
  assert.equal(B("I'm learning Spanish and I was wondering if you could make me a study plan."), "I'm learning Spanish. Make a study plan.");
  assert.equal(B("Can you write that in Python for me?"), "Write that in Python.");
  assert.equal(B("I need you to help me understand how DNS works."), "Explain how DNS works.");
  assert.equal(B("Could you maybe give me some tips?"), "Give some tips.");
});

test("question wrappers are unwrapped", () => {
  assert.equal(B("Can you please tell me what the capital of Australia is?"), "What is the capital of Australia?");
  assert.equal(B("Do you have any idea why it crashes?"), "Why does it crash?");
  assert.equal(B("I have been trying to figure out for a really long time how to center a div."), "How to center a div?");
  assert.equal(B("Can you take a look at it and tell me what is wrong with it?"), "What is wrong with it?");
  assert.equal(B("Basically what I want to do is I want to create a function."), "I want to create a function.");
});

test("apologies go, without leaving fragments", () => {
  assert.equal(B("Sorry if this is a dumb question! How do loops work?"), "How do loops work?");
  assert.equal(B("I'm really sorry to bother you, but can you explain recursion?"), "Explain recursion.");
  assert.equal(B("This might be a stupid question, but what is DNS?"), "What is DNS?");
});

test("labels keep their colon", () => {
  assert.equal(B("Here's the paragraph: we did well."), "Paragraph: we did well.");
  assert.equal(B("Summarize this article. Here it is: Prices rose."), "Summarize this article: Prices rose.");
  assert.equal(B("I just need the main points."), "I need the main points.");
});

test("max keeps grammar intact", () => {
  assert.equal(X("I read a few articles."), "I read a few articles.");
  assert.equal(X("Study 30 minutes a day."), "Study 30 minutes a day.");
  assert.equal(X("Make it fun but not over the top."), "Make it fun but not over the top.");
  assert.equal(X("What kind of dog is best?"), "What kind of dog is best?");
  assert.equal(X("Write me a poem. What do you think?"), "Write a poem.");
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
  assert.equal(B("Can u help me?"), "Help me.");
});

test("light level keeps filler and wordy phrases", () => {
  assert.equal(L("Hi! Could you please basically explain this in order to learn"), "Basically explain this in order to learn");
});

test("aggressive level drops hedges and intensifiers", () => {
  assert.equal(X("Option a or b, choose the best one. The function is slow."), "Option a or b, choose the best one. The function is slow.");
  assert.equal(X("I think the bug is really in the parser"), "The bug is in the parser");
});

test("unwrapped indirect questions become real questions", () => {
  assert.equal(B("Do you have any idea what I might be doing wrong?"), "What might I be doing wrong?");
  assert.equal(B("Do you know why it is slow?"), "Why is it slow?");
  assert.equal(B("I'm trying to figure out how I fix this."), "How do I fix this?");
  assert.equal(B("Do you know what it does?"), "What does it do?");
  assert.equal(B("I want to understand how my savings account grows."), "Explain how my savings account grows.");
  assert.equal(B("What I mean is simple."), "What I mean is simple."); // not unwrapped, not touched
  assert.equal(B("Do you know what it is?"), "What is it?");
  assert.equal(B("Do you know where they were?"), "Where were they?");
  assert.equal(B("Do you know what it has?"), "Explain what it has.");
  assert.equal(B("Do you know how it focuses the lens?"), "Explain how it focuses the lens.");
  assert.equal(B("Do you know where the config file is?"), "Where is the config file?");
  assert.equal(B("I was wondering how they built it."), "Explain how they built it.");
  // "do"/"have" as the main verb, not a helper.
  assert.equal(B("Do you know how it does that?"), "How does it do that?");
  assert.equal(B("Do you know why I have to restart it?"), "Why do I have to restart it?");
  assert.equal(B("Do you know why it has to restart?"), "Why does it have to restart?");
  assert.equal(B("Do you know what it did to the file?"), "What did it do to the file?");
  assert.equal(B("Do you know how they did it?"), "How did they do it?");
  assert.equal(B("Do you know why we need semicolons?"), "Why do we need semicolons?");
  // Contractions.
  assert.equal(B("Do you know why it's slow?"), "Why is it slow?");
  assert.equal(B("Do you know why it's been slow?"), "Why has it been slow?");
  assert.equal(B("Do you know why it doesn't work?"), "Why doesn't it work?");
  assert.equal(B("Do you know why they're late?"), "Why are they late?");
  // Already in question order.
  assert.equal(B("Do you know which library is best for charts?"), "Which library is best for charts?");
  assert.equal(B("I want to know how many calories are in an apple."), "How many calories are in an apple?");
  assert.equal(B("Do you know what time it is?"), "Explain what time it is.");
  assert.equal(B("Do you know why it does not work?"), "Why does it not work?");
  assert.equal(B("Do you know what it does?"), "What does it do?");
  // Subject questions keep their order.
  assert.equal(B("Do you know who wrote this?"), "Who wrote this?");
  assert.equal(B("Do you know what happened?"), "What happened?");
  assert.equal(B("Do you know why it dies?"), "Why does it die?");
  assert.equal(B("Do you know why it flies?"), "Why does it fly?");
  assert.equal(B("Do you know why python 3.12 is slow?"), "Explain why python 3.12 is slow.");
});

test("a stated intent and a later 'write it' merge into one request", () => {
  assert.equal(B("I need to write an email to my boss. Can you write it for me? Keep it short."), "Write an email to my boss. Keep it short.");
  assert.equal(B("I want to create a function that sums a list. Can you write that in Python for me?"), "Write a Python function that sums a list.");
  assert.equal(B("It's for school and I need to write an intro. Could you write one?"), "It's for school. Write an intro.");
  assert.equal(B("I need to write it today. Write it."), "I need to write it today. Write it."); // no object to carry over
  // "Make it X" is a property of the thing, not the request: both sentences stay.
  assert.equal(B("I need to write a cover letter. Can you make it sound enthusiastic?"), "I need to write a cover letter. Make it sound enthusiastic.");
  assert.equal(B("I need to make a cake. Make it chocolate."), "I need to make a cake. Make it chocolate.");
  assert.equal(B("For work, I need to write a report. Can you write it?"), "For work, I need to write a report. Write it.");
});

test("repeated subject and modal are folded", () => {
  assert.equal(B("It should be short and it should rhyme."), "It should be short and rhyme.");
  assert.equal(B("It should be short and it must rhyme."), "It should be short and it must rhyme.");
  // A "not" would spread to the second part.
  assert.equal(B("It must not crash and it must log errors."), "It must not crash and it must log errors.");
  assert.equal(B("It shouldn't use globals and it should be fast."), "It shouldn't use globals and it should be fast.");
});

test("I've-tried-everything filler goes, real attempts stay", () => {
  assert.equal(B("Why is it slow? I've tried a bunch of things but nothing seems to work."), "Why is it slow?");
  assert.equal(B("I have tried different colors for the button."), "I have tried different colors for the button.");
});

test("sentence case is fixed in sloppy text", () => {
  assert.equal(B("she likes cats. we have a dog. i think i'm stuck"), "She likes cats. We have a dog. I think I'm stuck");
  assert.equal(B("Use a lib, e.g. axios. node.js is fine."), "Use a lib, e.g. axios. node.js is fine.");
  assert.equal(B("Loop for i in range(3)"), "Loop for i in range(3)");
  assert.equal(B("it crashes when i click it. where do i start"), "It crashes when I click it. Where do I start");
  assert.equal(B("Stop if i is 0."), "Stop if i is 0.");
  assert.equal(B("Run the tests. npm test fails on CI."), "Run the tests. npm test fails on CI."); // writer uses capitals: leave casing
  assert.equal(B("so like why does it crash?"), "Why does it crash?");
  assert.equal(B("Like what?"), "Like what?");
  assert.equal(B("Like what you did before, make it blue."), "Like what you did before, make it blue.");
  assert.equal(B("Like, why does it crash?"), "Why does it crash?");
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
  assert.equal(X("Return **only** the JSON and `**kwargs`"), "Return only the JSON and `**kwargs`");
});
