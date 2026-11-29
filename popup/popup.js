import { getSettings, optimize, recordUse, clearHistory, strengthOf, strengthPatch, formatCount } from "../lib/optimize.js";
import { estimateTokens } from "../lib/compressor.js";
import { diffWords } from "../lib/diff.js";

const $ = (id) => document.getElementById(id);
const input = $("input");
const output = $("output");
const go = $("go");
const notice = $("notice");
const segButtons = [...document.querySelectorAll(".seg button")];

const DESCRIPTIONS = {
  light: "Removes greetings, thanks and politeness. Nothing else changes.",
  balanced: "Also cuts filler, wordy phrases and repeated sentences. Recommended.",
  aggressive: "Telegraphic: also drops articles and hedges. Models read it fine.",
  ai: "Claude rewrites the whole prompt (uses your API key).",
};

let settings = await getSettings();
let strength = strengthOf(settings);
let last = null; // { input, result, view, edited }
let page = null; // { tabId, host, hasComposer, text }
let loadedFromPage = false;

// ---------------------------------------------------------------- helpers
function showNotice(text, { error = false, action } = {}) {
  notice.hidden = !text;
  notice.classList.toggle("error", error);
  notice.textContent = text || "";
  if (action) {
    const b = document.createElement("button");
    b.className = "link";
    b.textContent = action.label;
    b.style.marginLeft = "6px";
    b.addEventListener("click", action.fn);
    notice.append(b);
  }
}
const openOptions = () => chrome.runtime.openOptionsPage();
const fmtPct = (pct) => (pct > 0 ? `−${pct}%` : pct < 0 ? `+${-pct}%` : "±0%");

function renderDiff(container, segments, fallbackText) {
  container.textContent = "";
  if (!segments) {
    container.textContent = fallbackText;
    return;
  }
  for (const seg of segments) {
    if (seg.t === "eq") container.append(document.createTextNode(seg.s));
    else {
      const el = document.createElement(seg.t);
      el.textContent = seg.s;
      container.append(el);
    }
  }
}

function timeAgo(ts) {
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ts).toLocaleDateString();
}

// ---------------------------------------------------------------- strength
function renderStrength() {
  for (const b of segButtons) b.setAttribute("aria-checked", String(b.dataset.s === strength));
  $("desc").textContent = DESCRIPTIONS[strength];
  if (strength === "ai" && !settings.apiKey) {
    showNotice("AI mode needs your Claude API key.", { action: { label: "Add it in Settings", fn: openOptions } });
  } else if (notice.textContent.startsWith("AI mode needs")) {
    showNotice("");
  }
}
for (const b of segButtons) {
  b.addEventListener("click", async () => {
    strength = b.dataset.s;
    await chrome.storage.local.set(strengthPatch(strength));
    settings = await getSettings();
    renderStrength();
    if (last) run();
  });
}

// ---------------------------------------------------------------- input
function renderInputMeta() {
  const n = estimateTokens(input.value);
  $("inTok").textContent = `~${n.toLocaleString()} token${n === 1 ? "" : "s"}`;
}
let draftTimer;
input.addEventListener("input", () => {
  renderInputMeta();
  loadedFromPage = false;
  $("fromHint").hidden = true;
  updateInsertLabel();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(() => chrome.storage.local.set({ draft: input.value }), 250);
});
$("clear").addEventListener("click", () => {
  input.value = "";
  input.dispatchEvent(new Event("input"));
  $("result").hidden = true;
  last = null;
  showNotice("");
  input.focus();
});

// ---------------------------------------------------------------- optimize
async function run() {
  const text = input.value;
  if (!text.trim()) {
    showNotice("Type or paste a prompt first.", { error: true });
    input.focus();
    return;
  }
  settings = await getSettings();
  go.classList.add("loading");
  go.disabled = true;
  $("goLabel").textContent = strength === "ai" ? "Claude is rewriting…" : "Squeezing…";
  try {
    const result = await optimize(text, { ...settings, ...strengthPatch(strength) });
    last = { input: text, result, view: last?.view || "diff", edited: null };
    renderResult();
    if (result.warning) {
      const needsKey = strength === "ai" && !settings.apiKey;
      showNotice(needsKey ? "AI mode needs your Claude API key. Showing local compression instead." : result.warning, {
        error: true,
        action: needsKey ? { label: "Add key", fn: openOptions } : undefined,
      });
    } else if (result.text === text.trim()) {
      showNotice(strength === "aggressive" || strength === "ai" ? "Already lean: nothing safe to cut." : "Already lean at this strength. Try Max or AI.");
    } else {
      showNotice("");
    }
  } catch (e) {
    showNotice(`Something went wrong: ${e?.message || e}`, { error: true });
  } finally {
    go.classList.remove("loading");
    go.disabled = false;
    $("goLabel").textContent = "Squeeze it";
  }
}

function finalText() {
  return last ? last.edited ?? last.result.text : "";
}

function renderResult() {
  const { result, view } = last;
  $("result").hidden = false;
  const after = last.edited != null ? estimateTokens(last.edited) : result.stats.after;
  const before = result.stats.before;
  const pct = before ? Math.round(((before - after) / before) * 100) : 0;
  $("pct").textContent = fmtPct(pct);
  $("pct").classList.toggle("flat", pct <= 0);
  $("nums").textContent = `${before.toLocaleString()} → ${after.toLocaleString()} tokens`;
  $("eng").textContent = result.engine === "ai" ? "AI" : "Local";
  $("bar").style.width = `${before ? Math.max(2, Math.min(100, (after / before) * 100)) : 100}%`;
  for (const b of document.querySelectorAll(".views button")) b.setAttribute("aria-pressed", String(b.dataset.v === view));
  $("diff").hidden = view !== "diff";
  output.hidden = view !== "text";
  if (view === "diff") renderDiff($("diff"), last.edited != null ? diffWords(last.input, last.edited) : result.diff, finalText());
  if (document.activeElement !== output) output.value = finalText();
  resetActionButtons();
}

for (const b of document.querySelectorAll(".views button")) {
  b.addEventListener("click", () => {
    if (!last) return;
    last.view = b.dataset.v;
    renderResult();
    if (last.view === "text") output.focus();
  });
}
output.addEventListener("input", () => {
  if (!last) return;
  last.edited = output.value;
  renderResult();
});

go.addEventListener("click", run);
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    e.preventDefault();
    run();
  } else if (e.altKey && /^[1-4]$/.test(e.key)) {
    e.preventDefault();
    segButtons[Number(e.key) - 1].click();
  }
});

// ---------------------------------------------------------------- copy / insert
function resetActionButtons() {
  for (const id of ["copy", "insert"]) $(id).classList.remove("done");
  $("copy").querySelector("span").textContent = "Copy";
  updateInsertLabel();
}

$("copy").addEventListener("click", async () => {
  const text = finalText();
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    output.hidden = false;
    output.select();
    document.execCommand("copy");
    output.hidden = last.view !== "text";
  }
  $("copy").querySelector("span").textContent = "Copied";
  $("copy").classList.add("done");
  recordUse({ before: last.input, after: text, engine: last.result.engine, site: "popup" });
});

function updateInsertLabel() {
  const btn = $("insert");
  btn.hidden = !page?.hasComposer;
  if (!page?.hasComposer) return;
  const label = loadedFromPage ? `Replace on ${page.short}` : page.text.trim() ? `Replace text on ${page.short}` : `Insert into ${page.short}`;
  $("insertLabel").textContent = label;
}

$("insert").addEventListener("click", async () => {
  const text = finalText();
  const btn = $("insert");
  btn.disabled = true;
  let status = "failed";
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: page.tabId, frameIds: [0] },
      func: async (value, useGrab) => {
        const E = globalThis.__prompt4dummiesEditor;
        if (!E) return "failed";
        let st = useGrab ? globalThis.__prompt4dummiesPopupGrab : null;
        if (!st || !st.el.isConnected) {
          const c = E.findComposer();
          st = c && E.stateFor(c);
        }
        return st ? E.put(st, value) : "nobox";
      },
      args: [text, loadedFromPage],
    });
    status = res?.result || "failed";
  } catch {
    status = "failed";
  }
  btn.disabled = false;
  if (status === "inserted" || status === "uncertain") {
    recordUse({ before: last.input, after: text, engine: last.result.engine, site: page.host });
    if (status === "uncertain") {
      await navigator.clipboard.writeText(text).catch(() => {});
      showNotice("Inserted, but check the text box. The result is also on your clipboard.");
    }
    $("insertLabel").textContent = "Done";
    btn.classList.add("done");
    input.value = "";
    chrome.storage.local.set({ draft: "" });
    if (status === "inserted") setTimeout(() => window.close(), 650);
  } else {
    await navigator.clipboard.writeText(text).catch(() => {});
    showNotice(status === "nobox" ? "Couldn't find the text box on the page. The result is on your clipboard." : "The page didn't accept the text. The result is on your clipboard; paste it with Ctrl+V.", { error: true });
  }
});

// ---------------------------------------------------------------- page integration
async function probePage() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id || !/^https?:/.test(tab.url || "")) return null;
    await chrome.scripting.executeScript({ target: { tabId: tab.id, frameIds: [0] }, files: ["content/editor.js"] });
    const [res] = await chrome.scripting.executeScript({
      target: { tabId: tab.id, frameIds: [0] },
      func: () => {
        const E = globalThis.__prompt4dummiesEditor;
        const c = E && E.findComposer();
        if (!c) return { hasComposer: false, text: "" };
        const st = E.grab(c);
        globalThis.__prompt4dummiesPopupGrab = st;
        return { hasComposer: true, text: st.text, scope: st.scope };
      },
    });
    const host = new URL(tab.url).hostname.replace(/^www\./, "");
    return { tabId: tab.id, host, short: host.length > 18 ? "page" : host, ...res.result };
  } catch {
    return null; // chrome:// pages, the Web Store, etc.
  }
}

function loadFromPage() {
  if (!page?.text) return;
  input.value = page.text;
  renderInputMeta();
  loadedFromPage = true;
  $("fromHint").textContent = `from ${page.host}${page.scope === "selection" ? " (selection)" : ""}`;
  $("fromHint").hidden = false;
  updateInsertLabel();
}
$("fromPage").addEventListener("click", () => {
  loadFromPage();
  input.focus();
});

// ---------------------------------------------------------------- history + stats
async function renderStats() {
  const { stats = { saved: 0, runs: 0 }, history = [] } = await chrome.storage.local.get(["stats", "history"]);
  const saved = $("saved");
  saved.textContent = "";
  const strong = document.createElement("strong");
  strong.textContent = `${formatCount(stats.saved || 0)}`;
  saved.append(strong, ` tokens saved · ${stats.runs || 0} prompt${stats.runs === 1 ? "" : "s"}`);
  $("histCount").hidden = !history.length;
  $("histCount").textContent = history.length;
  return { stats, history };
}

async function renderHistory() {
  const { stats, history } = await renderStats();
  const { keepHistory = true } = await chrome.storage.local.get("keepHistory");
  const list = $("histList");
  list.textContent = "";
  $("histEmpty").hidden = history.length > 0;
  $("histEmpty").textContent = keepHistory
    ? "Prompts you copy or insert show up here, so you can reuse them."
    : "History is off. Turn it on in Settings to keep recent prompts here.";
  $("clearHist").hidden = !history.length;
  $("histSummary").textContent = history.length ? `${history.length} recent · ${formatCount(stats.saved || 0)} tokens saved in total` : "";
  for (const item of history) {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.className = "hbtn";
    btn.type = "button";
    const meta = document.createElement("div");
    meta.className = "hmeta";
    const badge = document.createElement("span");
    badge.className = `badge${item.pct > 0 ? "" : " flat"}`;
    badge.textContent = fmtPct(item.pct);
    meta.append(`${item.site === "popup" ? "Popup" : item.site || "page"} · ${timeAgo(item.ts)}${item.engine === "ai" ? " · AI" : ""}`, badge);
    const text = document.createElement("div");
    text.className = "htext";
    text.textContent = item.after;
    btn.append(meta, text);
    li.append(btn);
    btn.addEventListener("click", () => {
      const open = li.querySelector(".hdetail");
      if (open) return open.remove();
      const detail = document.createElement("div");
      detail.className = "hdetail";
      const box = document.createElement("div");
      box.className = "diff box";
      renderDiff(box, diffWords(item.before, item.after), item.after);
      const row = document.createElement("div");
      row.className = "row";
      const reuse = document.createElement("button");
      reuse.className = "btn sm";
      reuse.textContent = "Edit again";
      reuse.addEventListener("click", () => {
        input.value = item.before;
        input.dispatchEvent(new Event("input"));
        selectTab("opt");
        run();
      });
      const copy = document.createElement("button");
      copy.className = "btn sm primary";
      copy.textContent = "Copy result";
      copy.addEventListener("click", async () => {
        await navigator.clipboard.writeText(item.after).catch(() => {});
        copy.textContent = "Copied";
      });
      row.append(reuse, copy);
      detail.append(box, row);
      li.append(detail);
    });
    list.append(li);
  }
}
$("clearHist").addEventListener("click", async () => {
  await clearHistory();
  renderHistory();
});

// ---------------------------------------------------------------- tabs
function selectTab(name) {
  for (const t of ["opt", "hist"]) {
    $(`tab-${t}`).hidden = t !== name;
    $(`tabBtn-${t}`).setAttribute("aria-selected", String(t === name));
  }
  if (name === "hist") renderHistory();
  else input.focus();
}
$("tabBtn-opt").addEventListener("click", () => selectTab("opt"));
$("tabBtn-hist").addEventListener("click", () => selectTab("hist"));
$("settings").addEventListener("click", openOptions);
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && ("stats" in changes || "history" in changes)) renderStats();
});

// ---------------------------------------------------------------- init
chrome.commands.getAll((cmds) => {
  const key = cmds.find((c) => c.name === "optimize-field")?.shortcut;
  const kbd = $("shortcut");
  if (key) kbd.textContent = key;
  else {
    kbd.textContent = "set shortcut";
    kbd.style.cursor = "pointer";
    kbd.addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));
  }
});

renderStrength();
renderStats();
const { draft = "" } = await chrome.storage.local.get("draft");
input.value = draft;
renderInputMeta();
input.focus();

page = await probePage();
if (page?.hasComposer) {
  if (page.text.trim()) {
    $("fromPage").hidden = false;
    $("fromPage").querySelector("span").textContent = `Load from ${page.host}`;
    if (!input.value.trim()) loadFromPage();
  }
  updateInsertLabel();
}
