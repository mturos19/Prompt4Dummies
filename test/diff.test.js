import { test } from "node:test";
import assert from "node:assert/strict";
import { diffWords, tokenize } from "../lib/diff.js";

const join = (segs, keep) => segs.filter((s) => keep.includes(s.t)).map((s) => s.s).join("");

test("diff reconstructs both sides exactly", () => {
  const pairs = [
    ["Hi, can you please explain DNS? Thanks!", "Explain DNS?"],
    ["same text", "same text"],
    ["", "new"],
    ["old", ""],
    ["a b c d e", "a c e f"],
    ["line one\nline two\n\nline three", "line one\nline three"],
  ];
  for (const [a, b] of pairs) {
    const d = diffWords(a, b);
    assert.equal(join(d, ["eq", "del"]), a, `before side: ${a}`);
    assert.equal(join(d, ["eq", "ins"]), b, `after side: ${b}`);
    for (let i = 1; i < d.length; i++) assert.notEqual(d[i].t, d[i - 1].t, "adjacent segments are merged");
  }
});

test("pure deletions show no insertions", () => {
  const d = diffWords("please fix the bug now", "fix the bug now");
  assert.deepEqual(d, [{ t: "del", s: "please " }, { t: "eq", s: "fix the bug now" }]);
});

test("returns null past the size cap", () => {
  const big = "word ".repeat(3000);
  assert.equal(diffWords(big, big.replace(/word/g, "w"), 1000), null);
});

test("tokenize keeps every character", () => {
  const s = "Hey!! can't\tdo it: 3.14 😅";
  assert.equal(tokenize(s).join(""), s);
});
