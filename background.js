// Service worker: answers the in-page UI (optimize, estimate, settings,
// history) and handles the keyboard shortcut and right-click menu.
import { getSettings, optimize, recordUse, strengthOf, strengthPatch, STRENGTHS } from "./lib/optimize.js";
import { estimateTokens, savings } from "./lib/compressor.js";
import { siteFor } from "./lib/sites.js";

const MENU_ID = "prompt4dummies-optimize";
const CONTENT_FILES = ["content/editor.js", "content/overlay.js"];

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: MENU_ID, title: "Squeeze prompt", contexts: ["editable", "selection"] });
  });
  if (details.reason === "install") chrome.runtime.openOptionsPage();
});

const hostOf = (url) => {
  try { return new URL(url).hostname; } catch { return ""; }
};

async function shortcutLabel() {
  const cmds = await chrome.commands.getAll();
  return cmds.find((c) => c.name === "optimize-field")?.shortcut || "";
}

// ---------------------------------------------------------------- messages
const handlers = {
  async "prompt4dummies:hello"(msg, sender) {
    const s = await getSettings();
    const site = siteFor(hostOf(sender.url || sender.tab?.url));
    return {
      auto: !!site && s.showButton && !s.disabledSites.includes(site.host),
      applyInstantly: s.applyInstantly,
      strength: strengthOf(s),
      hasKey: !!s.apiKey,
      shortcut: await shortcutLabel(),
    };
  },
  async "prompt4dummies:optimize"(msg) {
    if (typeof msg.text !== "string") return { error: "Nothing to optimize." };
    const s = await getSettings();
    const strength = STRENGTHS.includes(msg.strength) ? msg.strength : strengthOf(s);
    return optimize(msg.text, { ...s, ...strengthPatch(strength) });
  },
  async "prompt4dummies:estimate"(msg) {
    return { tokens: estimateTokens(String(msg.text || "")) };
  },
  async "prompt4dummies:estimatePair"(msg) {
    return savings(String(msg.before || ""), String(msg.after || ""));
  },
  async "prompt4dummies:setStrength"(msg) {
    if (STRENGTHS.includes(msg.strength)) await chrome.storage.local.set(strengthPatch(msg.strength));
    return { ok: true };
  },
  async "prompt4dummies:commit"(msg, sender) {
    if (typeof msg.before !== "string" || typeof msg.after !== "string") return { ok: false };
    await recordUse({ before: msg.before, after: msg.after, engine: msg.engine, site: msg.site || hostOf(sender.url || sender.tab?.url) });
    return { ok: true };
  },
  async "prompt4dummies:openOptions"() {
    await chrome.runtime.openOptionsPage();
    return { ok: true };
  },
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  const handler = msg && handlers[msg.type];
  if (!handler) return false;
  handler(msg, sender)
    .then(sendResponse)
    .catch((e) => sendResponse({ error: e?.message || String(e) }));
  return true; // async response
});

// ---------------------------------------------------------------- shortcut + menu
chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== MENU_ID || !tab?.id) return;
  trigger(tab.id, info.frameId ?? 0, info.selectionText || "");
});

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command !== "optimize-field") return;
  const id = tab?.id ?? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]?.id;
  if (id) trigger(id, undefined, "");
});

async function flashBadge(tabId, title) {
  try {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: "#d92d20" });
    await chrome.action.setBadgeText({ tabId, text: "!" });
    await chrome.action.setTitle({ tabId, title });
    setTimeout(() => {
      chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {});
      chrome.action.setTitle({ tabId, title: "Prompt4Dummies" }).catch(() => {});
    }, 5000);
  } catch { /* tab closed */ }
}

/** Run the in-page flow in the frame the user is working in. */
async function trigger(tabId, frameId, selectionText) {
  try {
    if (frameId === undefined) {
      // Shortcut: find the frame that has focus.
      frameId = 0;
      try {
        const probes = await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func: () => document.hasFocus() });
        const focused = probes.filter((p) => p.result);
        if (focused.length) frameId = focused[focused.length - 1].frameId; // innermost last
      } catch { /* some frames inaccessible: use the top frame */ }
    }
    const target = { tabId, frameIds: [frameId] };
    await chrome.scripting.executeScript({ target, files: CONTENT_FILES });
    await chrome.scripting.executeScript({
      target,
      func: (sel) => globalThis.__prompt4dummiesOverlay?.trigger({ selectionText: sel }),
      args: [selectionText],
    });
  } catch (e) {
    // chrome:// pages, the Web Store, the PDF viewer etc. don't allow scripts.
    flashBadge(tabId, `Prompt4Dummies can't run on this page (${e?.message || e}).`);
  }
}
