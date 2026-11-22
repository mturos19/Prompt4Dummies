// Settings, the optimize entry point, and the local history/stats store.
// Used by the background worker, the popup and the options page.
import { compress, savings } from "./compressor.js";
import { aiRewrite, DEFAULT_MODEL, MODELS } from "./ai.js";
import { diffWords } from "./diff.js";

export const DEFAULTS = Object.freeze({
  mode: "local", // "local" | "ai"
  level: "balanced", // "light" | "balanced" | "aggressive"
  stripEmoji: true,
  apiKey: "",
  model: DEFAULT_MODEL,
  showButton: true, // Squeeze button in AI chat apps
  disabledSites: [], // hosts from lib/sites.js where the button is off
  applyInstantly: false, // skip the preview panel
  keepHistory: true,
});

/** One control for the UI: three local levels plus AI. */
export const STRENGTHS = ["light", "balanced", "aggressive", "ai"];
export const strengthOf = (s) => (s.mode === "ai" ? "ai" : s.level);
export const strengthPatch = (strength) =>
  strength === "ai" ? { mode: "ai" } : { mode: "local", level: STRENGTHS.includes(strength) ? strength : "balanced" };

export async function getSettings() {
  const s = await chrome.storage.local.get(DEFAULTS);
  if (!MODELS.some((m) => m.id === s.model)) s.model = DEFAULT_MODEL;
  if (!Array.isArray(s.disabledSites)) s.disabledSites = [];
  return s;
}

/**
 * Optimize a prompt. AI failures never lose work: they fall back to local
 * compression and say why in `warning`.
 * @returns {Promise<{text: string, engine: "local"|"ai", warning: string,
 *   stats: ReturnType<typeof savings>, diff: ReturnType<typeof diffWords>}>}
 */
export async function optimize(input, settings) {
  const s = { ...DEFAULTS, ...settings };
  let text;
  let engine = "local";
  let warning = "";
  if (s.mode === "ai") {
    try {
      text = await aiRewrite(input, { apiKey: s.apiKey, model: s.model });
      engine = "ai";
    } catch (e) {
      warning = `AI rewrite failed: ${e.message} Used local compression instead.`;
    }
  }
  if (engine === "local") text = compress(input, { level: s.level, stripEmoji: s.stripEmoji });
  return { text, engine, warning, stats: savings(input, text), diff: diffWords(input, text) };
}

// ---- History and lifetime stats (chrome.storage.local only) ----------------

const HISTORY_MAX = 30;
const TEXT_MAX = 20000;
let queue = Promise.resolve(); // serialise read-modify-write

/** Record an optimization the user accepted (inserted or copied). */
export function recordUse({ before, after, engine = "local", site = "" }) {
  queue = queue
    .then(async () => {
      const { history = [], stats = { saved: 0, runs: 0 }, keepHistory = true } =
        await chrome.storage.local.get(["history", "stats", "keepHistory"]);
      const s = savings(before, after);
      const nextStats = { saved: (stats.saved || 0) + Math.max(0, s.saved), runs: (stats.runs || 0) + 1 };
      const patch = { stats: nextStats };
      if (keepHistory) {
        patch.history = [
          {
            id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
            ts: Date.now(),
            site,
            engine,
            before: before.slice(0, TEXT_MAX),
            after: after.slice(0, TEXT_MAX),
            beforeTokens: s.before,
            afterTokens: s.after,
            pct: s.pct,
          },
          ...history,
        ].slice(0, HISTORY_MAX);
      }
      await chrome.storage.local.set(patch);
    })
    .catch(() => {});
  return queue;
}

export async function clearHistory() {
  await chrome.storage.local.set({ history: [] });
}

export async function resetStats() {
  await chrome.storage.local.set({ stats: { saved: 0, runs: 0 } });
}

export function formatCount(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M`;
  if (n >= 10_000) return `${Math.round(n / 1000)}k`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}
