import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { SITES, siteFor } from "../lib/sites.js";

const manifest = JSON.parse(readFileSync(new URL("../manifest.json", import.meta.url), "utf8"));

test("content script matches equal the supported site list", () => {
  const matches = manifest.content_scripts.flatMap((c) => c.matches).sort();
  assert.deepEqual(matches, SITES.map((s) => s.match).sort());
});

test("every file the manifest references exists", () => {
  const files = [
    manifest.background.service_worker,
    manifest.action.default_popup,
    manifest.options_ui.page,
    ...Object.values(manifest.icons),
    ...Object.values(manifest.action.default_icon),
    ...manifest.content_scripts.flatMap((c) => c.js),
  ];
  for (const f of files) assert.ok(existsSync(new URL(`../${f}`, import.meta.url)), f);
});

test("siteFor matches hosts and subdomains only", () => {
  assert.equal(siteFor("chatgpt.com").name, "ChatGPT");
  assert.equal(siteFor("www.perplexity.ai").host, "perplexity.ai");
  assert.equal(siteFor("claude.ai").host, "claude.ai");
  assert.equal(siteFor("notclaude.ai"), null);
  assert.equal(siteFor("example.com"), null);
  assert.equal(siteFor(""), null);
});
