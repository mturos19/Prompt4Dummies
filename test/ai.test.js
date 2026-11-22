import { test } from "node:test";
import assert from "node:assert/strict";
import { aiRewrite, buildRequest, parseResponse, testKey, API_URL, API_VERSION, AIError } from "../lib/ai.js";

const okResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

test("request shape: model, effort, fallbacks, wrapped prompt", () => {
  const body = buildRequest("hi can u fix", "claude-opus-5-5");
  assert.equal(body.model, "claude-opus-5-5");
  assert.equal(body.max_tokens, 16000);
  assert.deepEqual(body.output_config, { effort: "low" });
  assert.equal(body.fallbacks, "default");
  assert.equal(body.messages.length, 1);
  assert.equal(body.messages[0].role, "user");
  assert.equal(body.messages[0].content, "<raw_prompt>\nhi can u fix\n</raw_prompt>");
  assert.ok(!("temperature" in body) && !("thinking" in body));
  // Haiku 5.5 has no server-side fallback.
  assert.ok(!("fallbacks" in buildRequest("x", "claude-haiku-5-5")));
});

test("sends the right headers and parses tagged output", async () => {
  let seen;
  const fetchImpl = async (url, init) => {
    seen = { url, init };
    return okResponse({
      stop_reason: "end_turn",
      content: [
        { type: "thinking", thinking: "" },
        { type: "text", text: "<optimized_prompt>\nFix the bug.\n</optimized_prompt>" },
      ],
    });
  };
  const out = await aiRewrite("hey can u pls fix the bug thx", { apiKey: "sk-test", fetchImpl });
  assert.equal(out, "Fix the bug.");
  assert.equal(seen.url, API_URL);
  assert.equal(seen.init.method, "POST");
  assert.equal(seen.init.headers["x-api-key"], "sk-test");
  assert.equal(seen.init.headers["anthropic-version"], API_VERSION);
  assert.equal(seen.init.headers["anthropic-dangerous-direct-browser-access"], "true");
  assert.equal(seen.init.headers["anthropic-beta"], "server-side-fallback-2026-07-01");
  assert.equal(JSON.parse(seen.init.body).model, "claude-opus-5-5");
});

test("untagged output is used as-is", () => {
  assert.equal(parseResponse({ stop_reason: "end_turn", content: [{ type: "text", text: "  Fix it.  " }] }), "Fix it.");
});

test("refusal, truncation and empty output are errors", () => {
  assert.throws(() => parseResponse({ stop_reason: "refusal", content: [] }), /declined/);
  assert.throws(() => parseResponse({ stop_reason: "max_tokens", content: [{ type: "text", text: "x" }] }), /cut off/);
  assert.throws(() => parseResponse({ stop_reason: "end_turn", content: [{ type: "text", text: "<optimized_prompt></optimized_prompt>" }] }), /empty/);
  assert.throws(() => parseResponse({}), /Unexpected/);
});

test("HTTP errors become readable messages", async () => {
  const cases = [
    [401, /Invalid API key/],
    [429, /Rate limited/],
    [529, /overloaded/],
    [500, /server error/],
    [400, /Bad request: nope/],
  ];
  for (const [status, re] of cases) {
    const fetchImpl = async () => okResponse({ type: "error", error: { type: "x", message: "nope" } }, status);
    await assert.rejects(aiRewrite("x", { apiKey: "k", fetchImpl }), (e) => e instanceof AIError && re.test(e.message) && e.status === status);
  }
});

test("missing key, network failure and timeout", async () => {
  await assert.rejects(aiRewrite("x", { apiKey: "" }), /No API key/);
  await assert.rejects(aiRewrite("x", { apiKey: "k", fetchImpl: async () => { throw new TypeError("Failed to fetch"); } }), /Network error/);
  const hang = (url, init) => new Promise((_, rej) => init.signal.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }))));
  await assert.rejects(aiRewrite("x", { apiKey: "k", fetchImpl: hang, timeoutMs: 20 }), /too long/);
});

test("testKey uses the free models endpoint without the beta header", async () => {
  let seen;
  await testKey("sk", { fetchImpl: async (url, init) => { seen = { url, init }; return okResponse({ data: [] }); } });
  assert.match(seen.url, /\/v1\/models\?limit=1$/);
  assert.equal(seen.init.headers["anthropic-beta"], undefined);
  await assert.rejects(testKey("bad", { fetchImpl: async () => okResponse({ error: { message: "invalid x-api-key" } }, 401) }), /Invalid API key/);
});
