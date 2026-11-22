import { getSettings, strengthOf, strengthPatch, clearHistory, resetStats, formatCount } from "../lib/optimize.js";
import { MODELS, testKey } from "../lib/ai.js";
import { SITES } from "../lib/sites.js";
import { compress, savings } from "../lib/compressor.js";
import { diffWords } from "../lib/diff.js";

const $ = (id) => document.getElementById(id);
const SAMPLE =
  "Hi ChatGPT! So basically I was wondering if you could please help me write a short email to my landlord about the broken heater, in order to get it fixed as soon as possible. I think it's really urgent. Thanks so much in advance!!";

let settings = await getSettings();

// ---------------------------------------------------------------- saving
let toastTimer;
function savedToast(text = "Saved") {
  const t = $("savedToast");
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 1400);
}
async function save(patch, quiet = false) {
  await chrome.storage.local.set(patch);
  settings = await getSettings();
  if (!quiet) savedToast();
}

// ---------------------------------------------------------------- strength + preview
function renderPreview() {
  const strength = strengthOf(settings);
  const box = $("preview");
  box.textContent = "";
  if (strength === "ai") {
    box.textContent = "Claude rewrites the prompt as a whole, e.g.: “Write a short email asking my landlord to urgently fix the broken heater.”";
    $("previewStats").textContent = settings.apiKey ? "" : "needs an API key";
    $("previewStats").style.color = settings.apiKey ? "" : "var(--warn-fg)";
    return;
  }
  const out = compress(SAMPLE, { level: strength, stripEmoji: settings.stripEmoji });
  for (const seg of diffWords(SAMPLE, out) || [{ t: "eq", s: out }]) {
    if (seg.t === "eq") box.append(document.createTextNode(seg.s));
    else {
      const el = document.createElement(seg.t);
      el.textContent = seg.s;
      box.append(el);
    }
  }
  const s = savings(SAMPLE, out);
  $("previewStats").style.color = "";
  $("previewStats").textContent = `${s.before} → ${s.after} tokens (−${s.pct}%)`;
}

for (const r of document.querySelectorAll('input[name="strength"]')) {
  r.checked = r.value === strengthOf(settings);
  r.addEventListener("change", async () => {
    await save(strengthPatch(r.value));
    renderPreview();
  });
}

// ---------------------------------------------------------------- toggles
for (const id of ["stripEmoji", "showButton", "applyInstantly", "keepHistory"]) {
  const el = $(id);
  el.checked = !!settings[id];
  el.addEventListener("change", async () => {
    await save({ [id]: el.checked });
    if (id === "stripEmoji") renderPreview();
    if (id === "showButton") renderSites();
  });
}

// ---------------------------------------------------------------- sites
function renderSites() {
  const wrap = $("sites");
  wrap.textContent = "";
  wrap.classList.toggle("off", !settings.showButton);
  for (const site of SITES) {
    const label = document.createElement("label");
    label.className = "site";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = !settings.disabledSites.includes(site.host);
    cb.addEventListener("change", async () => {
      const set = new Set(settings.disabledSites);
      if (cb.checked) set.delete(site.host);
      else set.add(site.host);
      await save({ disabledSites: [...set] });
    });
    const small = document.createElement("small");
    small.textContent = site.host;
    label.append(cb, document.createTextNode(site.name), small);
    wrap.append(label);
  }
}

// ---------------------------------------------------------------- API key + model
const apiKey = $("apiKey");
const modelSel = $("model");
for (const m of MODELS) modelSel.add(new Option(m.label, m.id));
apiKey.value = settings.apiKey;
modelSel.value = settings.model;

function keyStatus(text, kind = "") {
  $("keyStatus").textContent = text;
  $("keyStatus").className = `key-status ${kind}`;
}
let keyTimer;
apiKey.addEventListener("input", () => {
  clearTimeout(keyTimer);
  keyStatus("");
  keyTimer = setTimeout(async () => {
    await save({ apiKey: apiKey.value.trim() });
    renderPreview();
  }, 500);
});
$("toggleKey").addEventListener("click", () => {
  const show = apiKey.type === "password";
  apiKey.type = show ? "text" : "password";
  $("toggleKey").textContent = show ? "Hide" : "Show";
});
$("testKey").addEventListener("click", async () => {
  keyStatus("Testing…");
  try {
    await testKey(apiKey.value.trim());
    await save({ apiKey: apiKey.value.trim() }, true);
    keyStatus("Key works. AI rewrite is ready.", "ok");
  } catch (e) {
    keyStatus(e.message, "err");
  }
});
modelSel.addEventListener("change", () => save({ model: modelSel.value }));

// ---------------------------------------------------------------- data
$("clearHistory").addEventListener("click", async () => {
  await clearHistory();
  savedToast("History cleared");
});
$("resetStats").addEventListener("click", async () => {
  await resetStats();
  savedToast("Counter reset");
});
async function renderStat() {
  const { stats = { saved: 0 } } = await chrome.storage.local.get("stats");
  $("statSaved").textContent = formatCount(stats.saved || 0);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && "stats" in changes) renderStat();
});

// ---------------------------------------------------------------- shortcut
chrome.commands.getAll((cmds) => {
  const key = cmds.find((c) => c.name === "optimize-field")?.shortcut;
  $("shortcut").textContent = key || "no shortcut set";
});
$("openShortcuts").addEventListener("click", (e) => {
  e.preventDefault();
  chrome.tabs.create({ url: "chrome://extensions/shortcuts" });
});

renderPreview();
renderSites();
renderStat();
