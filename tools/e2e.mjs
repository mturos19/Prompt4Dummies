// End-to-end check in a real (headless) Chrome:
//   node tools/e2e.mjs ["C:/path/to/chrome.exe"] [--shots <dir>]
//
// 1. Loads the unpacked extension over the DevTools pipe; checks the service
//    worker, context menu, shortcut, options page and popup.
// 2. Runs content/editor.js against a plain textarea, a React-controlled
//    textarea, a plain contenteditable and a real ProseMirror editor.
// 3. Serves look-alike ChatGPT (dark) and Claude (light) pages at the real
//    https://chatgpt.com and https://claude.ai origins (host-resolver-rules +
//    a throwaway self-signed certificate), so the manifest's content script
//    injects for real. Then types into the composer, clicks the Squeeze
//    button, presses Replace, Undo, switches strength, and exercises the
//    shortcut path and "replace instantly".
// Needs network access (React/ProseMirror from esm.sh) and openssl for step 3.
import { spawn, execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, dirname } from "node:path";
import { createServer } from "node:http";
import { createServer as createHttpsServer } from "node:https";
import { fileURLToPath } from "node:url";
import { compress } from "../lib/compressor.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const shotsIdx = args.indexOf("--shots");
const SHOTS = shotsIdx >= 0 ? resolve(args.splice(shotsIdx, 2)[1]) : null;
const CHROME = args[0] || [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
].find(existsSync);
if (!CHROME) throw new Error("Chrome not found; pass its path as the first argument.");
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

let failures = 0;
const check = (name, cond, detail = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${cond ? "" : `  -> ${typeof detail === "string" ? detail : JSON.stringify(detail)}`}`);
  if (!cond) failures++;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------------------------------------------------------------- pages
const ESM = `
import { EditorState } from "https://esm.sh/prosemirror-state@1.4.3";
import { EditorView } from "https://esm.sh/prosemirror-view@1.33.8?deps=prosemirror-model@1.22.3,prosemirror-state@1.4.3";
import { schema } from "https://esm.sh/prosemirror-schema-basic@1.2.3?deps=prosemirror-model@1.22.3";
import { history, undo, redo } from "https://esm.sh/prosemirror-history@1.4.1?deps=prosemirror-model@1.22.3,prosemirror-state@1.4.3";
import { keymap } from "https://esm.sh/prosemirror-keymap@1.2.2?deps=prosemirror-state@1.4.3";
import { baseKeymap } from "https://esm.sh/prosemirror-commands@1.6.0?deps=prosemirror-model@1.22.3,prosemirror-state@1.4.3";
window.mkEditor = (mount, attrs) => new EditorView(mount, {
  state: EditorState.create({ schema, plugins: [history(), keymap({ "Mod-z": undo, "Mod-y": redo }), keymap(baseKeymap)] }),
  attributes: attrs,
});
window.pmTextOf = (v) => v.state.doc.textBetween(0, v.state.doc.content.size, "\\n");`;

const TEST_PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>prompt4dummies e2e</title></head><body>
<textarea id="plain"></textarea>
<div id="react-root"></div>
<div id="ce" contenteditable="true"></div>
<div id="pm"></div>
<script type="module">
import React from "https://esm.sh/react@18.3.1";
import { createRoot } from "https://esm.sh/react-dom@18.3.1/client";
function App() {
  const [v, setV] = React.useState("");
  return React.createElement(React.Fragment, null,
    React.createElement("textarea", { id: "react", value: v, onChange: (e) => setV(e.target.value) }),
    React.createElement("output", { id: "react-out" }, v));
}
createRoot(document.getElementById("react-root")).render(React.createElement(App));
${ESM}
window.pmView = mkEditor(document.getElementById("pm"), {});
window.pmText = () => pmTextOf(pmView);
window.ready = true;
</script></body></html>`;

const chatPage = ({ title, dark }) => `<!doctype html><html class="${dark ? "dark" : "light"}"><head><meta charset="utf-8"><title>${title}</title>
<style nonce="prompt4dummies">
  body { margin: 0; font: 16px/1.5 system-ui, sans-serif; background: ${dark ? "#212121" : "#faf9f5"}; color: ${dark ? "#ececec" : "#1f1e1d"}; }
  main { height: 100vh; display: flex; flex-direction: column; }
  .log { flex: 1; overflow: auto; padding: 32px max(24px, calc(50% - 360px)); }
  .msg { margin: 0 0 18px; padding: 12px 16px; border-radius: 18px; max-width: 70%; background: ${dark ? "#303030" : "#f0eee6"}; }
  .msg.me { margin-left: auto; }
  .dock { padding: 0 max(24px, calc(50% - 380px)) 28px; }
  .composer { background: ${dark ? "#303030" : "#ffffff"}; border-radius: ${dark ? 28 : 20}px; padding: 14px 18px 10px;
    border: ${dark ? "0" : "1px solid #e5e2d8"}; box-shadow: 0 2px 12px rgba(0,0,0,${dark ? ".25" : ".06"}); }
  .ProseMirror { outline: none; min-height: 28px; max-height: 240px; overflow: auto; white-space: pre-wrap; }
  .ProseMirror p { margin: 0; }
  .tools { display: flex; justify-content: space-between; margin-top: 8px; color: ${dark ? "#aaa" : "#777"}; font-size: 14px; }
  .send { width: 32px; height: 32px; border-radius: 50%; background: ${dark ? "#fff" : "#c96442"}; }
</style></head><body><main>
  <div class="log">
    <p class="msg me">Can you help me plan a trip?</p>
    <p class="msg">Of course! Where would you like to go, and for how long?</p>
  </div>
  <div class="dock"><form class="composer"><div id="mount"></div><div class="tools"><span>+ &nbsp; Tools</span><span class="send"></span></div></form></div>
</main>
<script type="module" nonce="prompt4dummies">
${ESM}
window.pmView = mkEditor(document.getElementById("mount"), ${dark ? '{ id: "prompt-textarea" }' : '{ "aria-label": "Write your prompt to Claude" }'});
window.pmText = () => pmTextOf(pmView);
window.ready = true;
</script></body></html>`;

const PAGES = {
  "chatgpt.com": chatPage({ title: "ChatGPT", dark: true }),
  "claude.ai": chatPage({ title: "Claude", dark: false }),
};
// claude.ai gets a lockdown CSP (stricter than the real site): no inline styles
// or scripts without a nonce, and Trusted Types with no policies allowed.
const STRICT_CSP = "default-src 'self' https://esm.sh; script-src 'nonce-prompt4dummies' https://esm.sh; style-src 'nonce-prompt4dummies'; require-trusted-types-for 'script'; trusted-types 'none'";
const serve = (req, res) => {
  const host = (req.headers.host || "").split(":")[0];
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", ...(host === "claude.ai" ? { "content-security-policy": STRICT_CSP } : {}) });
  res.end(PAGES[host] || TEST_PAGE);
};

const tmp = mkdtempSync(join(tmpdir(), "prompt4dummies-e2e-"));
const profile = join(tmp, "profile");
const httpServer = createServer(serve);
await new Promise((r) => httpServer.listen(0, "127.0.0.1", r));
const testUrl = `http://127.0.0.1:${httpServer.address().port}/`;

let httpsServer = null;
let httpsPort = 0;
try {
  execFileSync("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=prompt4dummies-e2e",
    "-addext", "subjectAltName=DNS:chatgpt.com,DNS:claude.ai",
    "-keyout", join(tmp, "key.pem"), "-out", join(tmp, "cert.pem"),
  ], { stdio: "ignore" });
  httpsServer = createHttpsServer({ key: readFileSync(join(tmp, "key.pem")), cert: readFileSync(join(tmp, "cert.pem")) }, serve);
  await new Promise((r) => httpsServer.listen(0, "127.0.0.1", r));
  httpsPort = httpsServer.address().port;
} catch {
  console.log("SKIP  chat-site tests (openssl not available)");
}

// ---------------------------------------------------------------- Chrome over the DevTools pipe
const chromeArgs = [
  "--headless=new",
  "--remote-debugging-pipe",
  "--enable-unsafe-extension-debugging",
  `--user-data-dir=${profile}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-gpu",
  "--window-size=1280,860",
];
if (httpsServer) {
  chromeArgs.push(`--host-resolver-rules=MAP chatgpt.com 127.0.0.1:${httpsPort}, MAP claude.ai 127.0.0.1:${httpsPort}`, "--ignore-certificate-errors");
}
chromeArgs.push("about:blank");
const chrome = spawn(CHROME, chromeArgs, { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });

const toChrome = chrome.stdio[3];
const fromChrome = chrome.stdio[4];
let nextId = 1;
const pending = new Map();
const listeners = new Set();
let buf = "";
fromChrome.on("data", (chunk) => {
  buf += chunk.toString("utf8");
  let i;
  while ((i = buf.indexOf("\0")) >= 0) {
    const msg = JSON.parse(buf.slice(0, i));
    buf = buf.slice(i + 1);
    if (msg.id && pending.has(msg.id)) {
      const { ok, bad } = pending.get(msg.id);
      pending.delete(msg.id);
      msg.error ? bad(new Error(`${msg.error.message} ${msg.error.data || ""}`)) : ok(msg.result);
    } else if (msg.method) {
      for (const l of listeners) l(msg);
    }
  }
});
const send = (method, params = {}, sessionId) =>
  new Promise((ok, bad) => {
    const id = nextId++;
    pending.set(id, { ok, bad });
    toChrome.write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + "\0");
  });

async function evaluate(sessionId, expression, contextId) {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, ...(contextId ? { contextId } : {}) }, sessionId);
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result.value;
}
async function waitFor(fn, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch { /* not ready */ }
    await sleep(100);
  }
  return last || false;
}
const waitExpr = (s, expr, ms, ctx) => waitFor(() => evaluate(s, expr, ctx), ms);

async function openTab(url, { width = 1280, height = 860 } = {}) {
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  const contexts = [];
  const listener = (m) => {
    if (m.sessionId === sessionId && m.method === "Runtime.executionContextCreated") contexts.push(m.params.context);
  };
  listeners.add(listener);
  await send("Runtime.enable", {}, sessionId);
  await send("Page.enable", {}, sessionId);
  await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }, sessionId);
  await send("Page.navigate", { url }, sessionId);
  return { targetId, sessionId, contexts };
}
const contentWorld = (tab) =>
  waitFor(() => [...tab.contexts].reverse().find((c) => c.auxData?.type === "isolated" && c.name === "Prompt4Dummies")?.id, 10000);

async function click(sessionId, x, y) {
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) {
    await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 }, sessionId);
  }
}
async function key(sessionId, keyName, code, extra = {}) {
  const keyCode = { Enter: 13, Escape: 27, "2": 50, "3": 51, "4": 52 }[keyName] || 0;
  const base = { key: keyName, code, windowsVirtualKeyCode: keyCode, nativeVirtualKeyCode: keyCode, ...extra };
  await send("Input.dispatchKeyEvent", { type: keyName.length === 1 ? "keyDown" : "rawKeyDown", ...base, ...(keyName.length === 1 ? { text: keyName } : {}) }, sessionId);
  await send("Input.dispatchKeyEvent", { type: "keyUp", ...base }, sessionId);
}
async function shot(sessionId, name, full = false) {
  if (!SHOTS) return;
  const { data } = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full }, sessionId);
  writeFileSync(join(SHOTS, `${name}.png`), Buffer.from(data, "base64"));
}
const center = (r) => [r.x + r.width / 2, r.y + r.height / 2];

try {
  // ============================================================ 1. extension
  const { id: extId } = await send("Extensions.loadUnpacked", { path: ROOT });
  check("extension loads (manifest valid)", !!extId, extId);

  const sw = await waitFor(async () => {
    const { targetInfos } = await send("Target.getTargets");
    return targetInfos.find((t) => t.type === "service_worker" && t.url.startsWith(`chrome-extension://${extId}/`));
  });
  check("service worker running", !!sw);
  const { sessionId: swS } = await send("Target.attachToTarget", { targetId: sw.targetId, flatten: true });
  await send("Runtime.enable", {}, swS);
  await send("Runtime.runIfWaitingForDebugger", {}, swS).catch(() => {});
  check("service worker has extension APIs", await waitExpr(swS, "typeof chrome !== 'undefined' && !!chrome.commands"));
  const cmds = await evaluate(swS, "chrome.commands.getAll().then(c => c.map(x => x.name))");
  check("shortcut command registered", cmds.includes("optimize-field"), cmds);
  const menuErr = await evaluate(swS, `new Promise(r => chrome.contextMenus.update("prompt4dummies-optimize", {}, () => r(chrome.runtime.lastError?.message || "")))`);
  check("context menu created", menuErr === "", menuErr);
  await sleep(400);
  const { targetInfos } = await send("Target.getTargets");
  check("options page opened on install", targetInfos.some((t) => t.url === `chrome-extension://${extId}/options/options.html`));

  // Options page.
  const opt = await openTab(`chrome-extension://${extId}/options/options.html`, { width: 900, height: 1000 });
  check("options: renders model list + site list", await waitExpr(opt.sessionId, "document.querySelectorAll('#model option').length === 3 && document.querySelectorAll('#sites input').length === 9"));
  check("options: preview shows a diff", await waitExpr(opt.sessionId, "document.querySelectorAll('#preview del').length > 3"));
  await evaluate(opt.sessionId, "document.querySelector('input[name=strength][value=aggressive]').click()");
  check("options: saves strength", await waitExpr(opt.sessionId, "chrome.storage.local.get(['mode','level']).then(s => s.mode === 'local' && s.level === 'aggressive')"));
  await waitExpr(opt.sessionId, "document.getElementById('savedToast').hidden", 3000);
  await shot(opt.sessionId, "options", true);
  await evaluate(opt.sessionId, "document.querySelector('input[name=strength][value=balanced]').click()");
  await waitExpr(opt.sessionId, "chrome.storage.local.get('level').then(s => s.level === 'balanced')");

  // Popup (opened as a tab, popup-sized).
  const pop = await openTab(`chrome-extension://${extId}/popup/popup.html`, { width: 420, height: 640 });
  await waitExpr(pop.sessionId, "document.readyState === 'complete' && !!document.querySelector('#go')");
  await sleep(300);
  await evaluate(pop.sessionId, `{ const i = document.querySelector('#input');
    i.value = "hey!! can you pls explain how DNS works in order to debug my site? I have tried everything lol. thanks in advance!!";
    i.dispatchEvent(new Event('input')); document.querySelector('#go').click(); }`);
  const popOut = await waitExpr(pop.sessionId, "!document.querySelector('#result').hidden && document.querySelector('#output').value");
  check("popup: produces optimized text", popOut === "Explain how DNS works to debug my site. I have tried everything.", popOut);
  check("popup: shows savings + diff", await waitExpr(pop.sessionId, "/\\u2212\\d+%/.test(document.querySelector('#pct').textContent) && document.querySelectorAll('#diff del').length > 0"));
  await shot(pop.sessionId, "popup");
  await send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: "light" }] }, pop.sessionId);
  await sleep(250);
  await shot(pop.sessionId, "popup-light");
  await send("Emulation.setEmulatedMedia", { features: [] }, pop.sessionId);
  check("popup: no horizontal overflow", await evaluate(pop.sessionId, "document.body.scrollWidth <= document.body.clientWidth && document.documentElement.scrollWidth <= 420"));
  await evaluate(pop.sessionId, "document.querySelector('#copy').click()");
  check("popup: copy records history", await waitExpr(pop.sessionId, "chrome.storage.local.get('history').then(s => s.history?.length === 1 && s.history[0].site === 'popup')"));
  await evaluate(pop.sessionId, "document.querySelector('.seg button[data-s=ai]').click()");
  check("popup: AI without key explains why", await waitExpr(pop.sessionId, "/API key/.test(document.querySelector('#notice').textContent)"));
  await evaluate(pop.sessionId, "document.querySelector('.seg button[data-s=balanced]').click()");
  await evaluate(pop.sessionId, "document.querySelector('#tabBtn-hist').click()");
  check("popup: history tab lists it", await waitExpr(pop.sessionId, "document.querySelectorAll('#histList li').length === 1"));
  await evaluate(pop.sessionId, "document.querySelector('#histList .hbtn').click()");
  await sleep(150);
  await shot(pop.sessionId, "popup-history");

  // ============================================================ 2. editor.js on real editors
  const page = await openTab(testUrl);
  check("test page loaded React + ProseMirror", await waitExpr(page.sessionId, "window.ready === true", 30000));
  await evaluate(page.sessionId, readFileSync(join(ROOT, "content/editor.js"), "utf8"));
  const E = "globalThis.__prompt4dummiesEditor";
  const RESULT = "Fix the bug.\nKeep tests green.";
  const put = (stateExpr, text) => `(async () => ${E}.put(${stateExpr}, ${JSON.stringify(text)}))()`;

  await evaluate(page.sessionId, `{ const p = document.querySelector('#plain'); p.value = 'hey can you pls fix the bug'; p.focus(); }`);
  let g = await evaluate(page.sessionId, `(() => { const g = ${E}.grab(); window.g = g; return { kind: g.kind, scope: g.scope, text: g.text }; })()`);
  check("textarea: grab", g.kind === "field" && g.scope === "all" && g.text === "hey can you pls fix the bug", g);
  check("textarea: put", (await evaluate(page.sessionId, put("window.g", RESULT))) === "inserted" && (await evaluate(page.sessionId, "document.querySelector('#plain').value")) === RESULT);

  await evaluate(page.sessionId, `{ const p = document.querySelector('#plain'); p.value = 'KEEP pls fix it KEEP'; p.focus(); p.setSelectionRange(5, 15); }`);
  g = await evaluate(page.sessionId, `(() => { const g = ${E}.grab(); window.g = g; return { scope: g.scope, text: g.text }; })()`);
  check("textarea: grab selection", g.scope === "selection" && g.text === "pls fix it", g);
  await evaluate(page.sessionId, put("window.g", "Fix it"));
  check("textarea: put selection only", (await evaluate(page.sessionId, "document.querySelector('#plain').value")) === "KEEP Fix it KEEP");
  check("textarea: native undo works", (await evaluate(page.sessionId, "document.execCommand('undo'), document.querySelector('#plain').value")) === "KEEP pls fix it KEEP");

  await evaluate(page.sessionId, `document.querySelector('#react').focus(); document.execCommand('insertText', false, 'could you please fix the bug thanks');`);
  await evaluate(page.sessionId, put(`${E}.grab()`, RESULT));
  check("react: component state updated", (await waitExpr(page.sessionId, `document.querySelector('#react-out').textContent === ${JSON.stringify(RESULT)}`, 2000)) === true);

  await evaluate(page.sessionId, `{ const c = document.querySelector('#ce'); c.textContent = 'hello can you fix this'; c.focus(); }`);
  const ceRes = await evaluate(page.sessionId, put(`${E}.grab()`, RESULT));
  check("contenteditable: put", ceRes === "inserted", ceRes);

  await evaluate(page.sessionId, `pmView.focus(); document.execCommand('insertText', false, 'hey could you please fix the bug, thanks!');`);
  await sleep(100);
  const pmRes = await evaluate(page.sessionId, put(`${E}.grab()`, RESULT));
  await sleep(100);
  check("prosemirror: editor state replaced (not appended)", pmRes === "inserted" && (await evaluate(page.sessionId, "pmText()")) === RESULT, await evaluate(page.sessionId, "pmText()"));
  await evaluate(page.sessionId, `(() => {
    const doc = pmView.state.doc; let from = -1;
    doc.descendants((n, pos) => { if (n.isText && from < 0) { const i = n.text.indexOf('bug'); if (i >= 0) from = pos + i; } });
    pmView.dispatch(pmView.state.tr.setSelection(pmView.state.selection.constructor.create(doc, from, from + 3))); pmView.focus();
  })()`);
  await sleep(100);
  g = await evaluate(page.sessionId, `(() => { const g = ${E}.grab(); window.g = g; return { scope: g.scope, text: g.text }; })()`);
  check("prosemirror: grab selection", g.scope === "selection" && g.text === "bug", g);
  await evaluate(page.sessionId, put("window.g", "crash"));
  await sleep(100);
  check("prosemirror: put selection only", (await evaluate(page.sessionId, "pmText()")) === "Fix the crash.\nKeep tests green.", await evaluate(page.sessionId, "pmText()"));
  await evaluate(page.sessionId, `document.activeElement.blur(); getSelection().removeAllRanges();`);
  check("no editable focused: grab returns null", (await evaluate(page.sessionId, `${E}.grab()`)) === null);

  // ============================================================ 3. chat sites with the real content script
  if (httpsServer) {
    for (const site of [
      { host: "chatgpt.com", theme: "dark" },
      { host: "claude.ai", theme: "light" },
    ]) {
      const tab = await openTab(`https://${site.host}/`);
      const s = tab.sessionId;
      check(`${site.host}: page loaded`, await waitExpr(s, "window.ready === true", 30000));
      const ctx = await contentWorld(tab);
      check(`${site.host}: content script injected`, !!ctx);
      if (!ctx) continue;
      const inspect = () => evaluate(s, "globalThis.__prompt4dummiesOverlay.inspect()", ctx);
      check(`${site.host}: button enabled for this site`, (await waitFor(async () => (await inspect()).auto)) === true);
      check(`${site.host}: no button while composer is empty`, (await inspect()).pill === null);

      // Click into the composer and really type.
      const box = await evaluate(s, "JSON.parse(JSON.stringify(pmView.dom.getBoundingClientRect()))");
      await click(s, ...center(box));
      const PROMPT = "hey!! so basically i was wondering if you could pls help me write a python script that reads a csv file and stuff lol thanks in advance!!";
      await send("Input.insertText", { text: PROMPT }, s);
      check(`${site.host}: typing reached the editor`, (await waitExpr(s, `pmText() === ${JSON.stringify(PROMPT)}`, 3000)) === true);
      const pillState = await waitFor(async () => {
        const st = await inspect();
        return st.pill && st.count !== "~0" ? st : null;
      }, 5000);
      check(`${site.host}: Squeeze button appears with a token count`, !!pillState?.pill, pillState);
      check(`${site.host}: theme matches the page (${site.theme})`, pillState?.theme === site.theme, pillState?.theme);
      const formRect = await evaluate(s, "JSON.parse(JSON.stringify(document.querySelector('.composer').getBoundingClientRect()))");
      check(`${site.host}: button sits just above the composer`, pillState && pillState.pill.y + pillState.pill.height <= formRect.y && pillState.pill.y > formRect.y - 50, { pill: pillState?.pill, formRect });
      await sleep(250); // let the pop-in animation finish
      await shot(s, `${site.host}-1-pill`);

      // Open the panel.
      await click(s, ...center(pillState.pill));
      const panelState = await waitFor(async () => {
        const st = await inspect();
        return st.panel && !st.panel.loading ? st : null;
      }, 5000);
      check(`${site.host}: panel opens with a diff`, !!panelState && panelState.panel.diffHTML.includes("<del>"), panelState?.panel);
      check(`${site.host}: panel shows token savings`, /\u2212\d+%/.test(panelState?.panel.nums || ""), panelState?.panel.nums);
      check(`${site.host}: panel sits above the composer`, panelState && panelState.panel.rect.y + panelState.panel.rect.height <= formRect.y + 1, panelState?.panel.rect);
      check(`${site.host}: editor still holds the original`, (await evaluate(s, "pmText()")) === PROMPT);
      await shot(s, `${site.host}-2-panel`);

      // Strength keys: 3 = Max.
      await key(s, "3", "Digit3");
      const maxState = await waitFor(async () => {
        const st = await inspect();
        return st.panel && !st.panel.loading && st.panel.strength === "aggressive" ? st : null;
      }, 5000);
      check(`${site.host}: key 3 switches to Max`, !!maxState, (await inspect()).panel);
      await key(s, "2", "Digit2"); // back to balanced
      await waitFor(async () => (await inspect()).panel?.strength === "balanced" && !(await inspect()).panel.loading, 5000);

      // Replace with Enter.
      await key(s, "Enter", "Enter");
      const expected = compress(PROMPT, { level: "balanced" });
      check(`${site.host}: Enter replaces the editor content`, (await waitExpr(s, `pmText() === ${JSON.stringify(expected)}`, 4000)) === true, await evaluate(s, "pmText()"));
      const afterReplace = await waitFor(async () => {
        const st = await inspect();
        return st.toast ? st : null;
      }, 3000);
      check(`${site.host}: confirmation toast with Undo`, /Saved ~\d+ tokens/.test(afterReplace?.toast || "") && !!afterReplace?.toastAction, afterReplace?.toast);
      const newCount = await waitFor(async () => {
        const st = await inspect();
        return st.pill && st.count !== pillState.count ? st.count : null;
      }, 3000);
      await shot(s, `${site.host}-3-replaced`);
      check(`${site.host}: button token count refreshes after Replace`, !!newCount, { before: pillState.count, after: newCount });

      // Undo from the toast.
      await click(s, ...center(afterReplace.toastAction));
      check(`${site.host}: Undo restores the original`, (await waitExpr(s, `pmText() === ${JSON.stringify(PROMPT)}`, 4000)) === true, await evaluate(s, "pmText()"));
      check(`${site.host}: Undo confirms`, /Restored/.test(await waitFor(async () => (await inspect()).toast.includes("Restored") && (await inspect()).toast, 3000) || ""));

      // Esc closes the panel without changing anything.
      const pill2 = await waitFor(async () => (await inspect()).pill, 4000);
      await click(s, ...center(pill2));
      await waitFor(async () => (await inspect()).panel && !(await inspect()).panel.loading, 4000);
      const focusInfo = await evaluate(s, "({ active: document.activeElement?.tagName, hasFocus: document.hasFocus() })");
      await key(s, "Escape", "Escape");
      check(`${site.host}: Esc closes the panel`, (await waitFor(async () => (await inspect()).panel === null, 2000)) === true, focusInfo);
      check(`${site.host}: Esc leaves the text alone`, (await evaluate(s, "pmText()")) === PROMPT);

      // Shortcut path (same calls the background makes), selection only.
      const NEEDLE = "i was wondering if you could pls help me write";
      await evaluate(s, `(() => {
        const doc = pmView.state.doc; let from = -1; const needle = ${JSON.stringify(NEEDLE)};
        doc.descendants((n, pos) => { if (n.isText && from < 0) { const i = n.text.indexOf(needle); if (i >= 0) from = pos + i; } });
        pmView.dispatch(pmView.state.tr.setSelection(pmView.state.selection.constructor.create(doc, from, from + needle.length))); pmView.focus();
      })()`);
      await sleep(100);
      // What the background does: inject both files (a no-op when already there), then call trigger().
      const reinject = `${readFileSync(join(ROOT, "content/editor.js"), "utf8")};
${readFileSync(join(ROOT, "content/overlay.js"), "utf8")}`;
      const runTrigger = async () => {
        await evaluate(s, "globalThis.__prompt4dummiesPrev = globalThis.__prompt4dummiesOverlay", ctx);
        await evaluate(s, reinject, ctx);
        if (!(await evaluate(s, "globalThis.__prompt4dummiesPrev === globalThis.__prompt4dummiesOverlay", ctx))) throw new Error("re-injection replaced the overlay");
        return evaluate(s, "globalThis.__prompt4dummiesOverlay.trigger({})", ctx);
      };
      const trig = await runTrigger();
      const selPanel = await waitFor(async () => {
        const st = await inspect();
        return st.panel && !st.panel.loading ? st : null;
      }, 4000);
      check(`${site.host}: shortcut opens panel for the selection`, trig === "panel" && /selected text/.test(selPanel?.panel.note || ""), { trig, panel: selPanel?.panel });
      await key(s, "Enter", "Enter");
      const partial = PROMPT.replace(NEEDLE, compress(NEEDLE, { level: "balanced" }));
      check(`${site.host}: only the selection was squeezed`, (await waitExpr(s, `pmText() === ${JSON.stringify(partial)}`, 4000)) === true, { got: await evaluate(s, "pmText()"), want: partial });

      // "Replace instantly" setting.
      await evaluate(swS, "chrome.storage.local.set({ applyInstantly: true })");
      await sleep(300);
      await evaluate(s, `pmView.focus()`);
      const instant = await runTrigger();
      const full = compress(await evaluate(s, "pmText()"), { level: "balanced" });
      check(`${site.host}: instant mode replaces without a panel`, instant === "inserted" && (await inspect()).panel === null, instant);
      check(`${site.host}: instant result is correct`, (await waitExpr(s, "pmText()", 2000)) === full, await evaluate(s, "pmText()"));
      await evaluate(swS, "chrome.storage.local.set({ applyInstantly: false })");

      // Turning the site off hides the button live.
      await evaluate(swS, `chrome.storage.local.set({ disabledSites: ["${site.host}"] })`);
      check(`${site.host}: disabling the site hides the button`, (await waitFor(async () => !(await inspect()).auto && (await inspect()).pill === null, 3000)) === true);
      await evaluate(swS, "chrome.storage.local.set({ disabledSites: [] })");
    }
    const hist = await evaluate(swS, "chrome.storage.local.get(['history','stats']).then(s => ({ n: s.history.length, sites: [...new Set(s.history.map(h => h.site))], saved: s.stats.saved }))");
    check("history recorded from both chat sites", hist.sites.includes("chatgpt.com") && hist.sites.includes("claude.ai") && hist.saved > 0, hist);
  }
} catch (e) {
  failures++;
  console.error("ERROR", e);
} finally {
  chrome.kill();
  httpServer.close();
  httpsServer?.close();
  await sleep(600);
  try { rmSync(tmp, { recursive: true, force: true }); } catch { /* Chrome may still hold files */ }
}
console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
