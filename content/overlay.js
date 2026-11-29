// In-page UI: the floating "Squeeze" button on AI chat composers, the preview
// panel (diff, strength switcher, Replace/Copy), and toasts with Undo.
// Classic content script; needs content/editor.js loaded first. Everything is
// rendered in a closed shadow root so the page's CSS can't reach it.
(() => {
  if (globalThis.__prompt4dummiesOverlay) return;
  const E = globalThis.__prompt4dummiesEditor;
  if (!E) return;

  // ---------------------------------------------------------------- messaging
  const alive = () => {
    try { return !!chrome.runtime?.id; } catch { return false; }
  };
  const send = (msg) =>
    new Promise((resolve) => {
      if (!alive()) return resolve(undefined);
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          void chrome.runtime.lastError;
          resolve(res);
        });
      } catch {
        resolve(undefined);
      }
    });

  let cfg = { auto: false, applyInstantly: false, strength: "balanced", hasKey: false, shortcut: "" };
  const ready = refreshConfig();
  async function refreshConfig() {
    const res = await send({ type: "prompt4dummies:hello" });
    if (res) cfg = res;
    schedule();
  }
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (Object.keys(changes).every((k) => k === "history" || k === "stats" || k === "draft")) return;
      refreshConfig();
    });
  } catch { /* context gone */ }

  // ---------------------------------------------------------------- icons
  const ICON_SQUEEZE =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="10.9" y="3.5" width="2.2" height="17" rx="1.1" fill="currentColor"/><path d="M8.6 12 2.8 6.6v10.8zM15.4 12l5.8-5.4v10.8z" fill="currentColor"/></svg>';
  const ICON_SPARK =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2c.7 5.6 2.9 8.3 8.5 9-5.6.7-7.8 3.4-8.5 9-.7-5.6-2.9-8.3-8.5-9 5.6-.7 7.8-3.4 8.5-9z" fill="currentColor"/></svg>';
  const ICON_X =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

  // ---------------------------------------------------------------- styles
  const CSS = `
  :host { all: initial; }
  * { box-sizing: border-box; }
  .wrap {
    --bg: #ffffff; --bg2: #f6f6f8; --fg: #18181b; --muted: #6b6b76; --line: rgba(20,20,40,.1);
    --a1: #7c5cff; --a2: #3d7bff; --good: #0f9d6b;
    --del-bg: rgba(239,68,68,.12); --del-fg: #c0262d; --ins-bg: rgba(16,185,129,.16); --ins-fg: #04724f;
    --warn-bg: #fff6e5; --warn-fg: #8a4b00;
    --shadow: 0 18px 50px -12px rgba(20,20,60,.35), 0 2px 8px rgba(20,20,60,.08);
    font: 13px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    color: var(--fg); -webkit-font-smoothing: antialiased;
  }
  :host([data-theme="dark"]) .wrap {
    --bg: #1f1f24; --bg2: #26262c; --fg: #f2f2f5; --muted: #a3a3ad; --line: rgba(255,255,255,.1);
    --del-bg: rgba(248,113,113,.16); --del-fg: #ff9b9b; --ins-bg: rgba(52,211,153,.16); --ins-fg: #6ee7b7;
    --warn-bg: #3a2c12; --warn-fg: #ffcf87; --good: #34d399;
    --shadow: 0 18px 50px -12px rgba(0,0,0,.7), 0 2px 8px rgba(0,0,0,.4);
  }
  svg { width: 16px; height: 16px; display: block; flex: none; }
  button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; padding: 0; }
  button:focus-visible, textarea:focus-visible { outline: 2px solid var(--a1); outline-offset: 2px; }

  /* ---- pill ---- */
  .pill {
    position: fixed; display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 6px 0 9px;
    border-radius: 999px; color: #fff; font-weight: 600; font-size: 12px; letter-spacing: .1px;
    background: linear-gradient(135deg, var(--a1), var(--a2));
    box-shadow: 0 6px 18px -6px rgba(76,80,255,.6), inset 0 1px 0 rgba(255,255,255,.25);
    transition: transform .15s ease, box-shadow .15s ease, opacity .15s ease;
    animation: pop .18s ease-out; white-space: nowrap;
  }
  .pill:hover { transform: translateY(-1px); box-shadow: 0 10px 24px -6px rgba(76,80,255,.7), inset 0 1px 0 rgba(255,255,255,.25); }
  .pill:active { transform: translateY(0); }
  .pill svg { width: 14px; height: 14px; }
  .pill .count { background: rgba(255,255,255,.22); border-radius: 999px; padding: 2px 7px; font-weight: 600; font-variant-numeric: tabular-nums; font-size: 11px; }
  .pill[hidden], .panel[hidden], .toast[hidden], [hidden] { display: none !important; }

  /* ---- panel ---- */
  .panel {
    position: fixed; display: flex; flex-direction: column; max-height: min(460px, calc(100vh - 24px));
    background: var(--bg); color: var(--fg); border: 1px solid var(--line); border-radius: 16px;
    box-shadow: var(--shadow); overflow: hidden; animation: rise .16s ease-out; outline: none;
  }
  .head { display: flex; align-items: center; gap: 10px; padding: 10px 10px 10px 12px; border-bottom: 1px solid var(--line); }
  .brand { display: flex; align-items: center; gap: 8px; font-weight: 650; font-size: 13px; margin-right: auto; white-space: nowrap; }
  .logo { width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center; color: #fff; background: linear-gradient(135deg, var(--a1), var(--a2)); }
  .logo svg { width: 14px; height: 14px; }
  .seg { display: inline-flex; padding: 3px; gap: 2px; background: var(--bg2); border: 1px solid var(--line); border-radius: 10px; }
  .seg button { height: 26px; padding: 0 10px; border-radius: 7px; font-size: 12px; font-weight: 550; color: var(--muted); display: inline-flex; align-items: center; gap: 4px; transition: background .12s, color .12s; }
  .seg button:hover { color: var(--fg); }
  .seg button[aria-checked="true"] { background: var(--bg); color: var(--fg); box-shadow: 0 1px 2px rgba(0,0,0,.12), 0 0 0 1px var(--line); }
  .seg button[data-s="ai"][aria-checked="true"] { color: var(--a1); }
  .seg button svg { width: 13px; height: 13px; }
  .x { width: 28px; height: 28px; border-radius: 8px; display: grid; place-items: center; color: var(--muted); }
  .x:hover { background: var(--bg2); color: var(--fg); }

  .body { padding: 10px 14px 12px; overflow: auto; min-height: 72px; }
  .bodyhead { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .legend { display: inline-flex; gap: 6px; font-size: 11px; }
  .legend del, .legend ins { padding: 1px 6px !important; }
  .views { display: inline-flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--bg2); }
  .views button { font-size: 11px; padding: 2px 8px; border-radius: 6px; color: var(--muted); font-weight: 550; }
  .views button[aria-pressed="true"] { background: var(--bg); color: var(--fg); box-shadow: 0 0 0 1px var(--line); }
  .diff { white-space: pre-wrap; word-break: break-word; font-size: 14px; line-height: 1.6; }
  .diff del, .legend del { text-decoration: line-through; text-decoration-thickness: 1.5px; color: var(--del-fg); background: var(--del-bg); border-radius: 4px; padding: 0 1px; }
  .diff ins, .legend ins { text-decoration: none; color: var(--ins-fg); background: var(--ins-bg); border-radius: 4px; padding: 0 1px; }
  .edit { width: 100%; min-height: 120px; resize: vertical; border: 1px solid var(--line); border-radius: 10px; padding: 10px 12px;
    font: 14px/1.55 inherit; font-family: inherit; color: var(--fg); background: var(--bg2); }
  .skeleton { display: grid; gap: 8px; padding: 4px 0; }
  .skeleton i { display: block; height: 12px; border-radius: 6px; background: linear-gradient(90deg, var(--bg2) 0%, var(--line) 50%, var(--bg2) 100%); background-size: 200% 100%; animation: shimmer 1.1s linear infinite; }
  .skeleton i:nth-child(2) { width: 85%; } .skeleton i:nth-child(3) { width: 60%; }
  .skeleton span { font-size: 12px; color: var(--muted); }

  .note { margin: 0 14px 10px; padding: 8px 10px; border-radius: 10px; background: var(--warn-bg); color: var(--warn-fg); font-size: 12px; display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .note button { font-weight: 650; text-decoration: underline; white-space: nowrap; }

  .foot { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-top: 1px solid var(--line); background: var(--bg2); }
  .meter { display: flex; align-items: center; gap: 10px; margin-right: auto; min-width: 0; }
  .bar { width: 72px; height: 6px; border-radius: 99px; background: var(--line); overflow: hidden; flex: none; }
  .bar i { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--a1), var(--a2)); transition: width .3s ease; }
  .nums { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nums b { color: var(--good); font-weight: 700; margin-left: 4px; }
  .nums .eng { margin-left: 6px; padding: 1px 6px; border-radius: 6px; background: var(--bg); border: 1px solid var(--line); font-size: 11px; }
  .btn { height: 32px; padding: 0 12px; border-radius: 10px; font-weight: 600; font-size: 13px; display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
  .ghost { border: 1px solid var(--line); background: var(--bg); }
  .ghost:hover { border-color: var(--muted); }
  .primary { color: #fff; background: linear-gradient(135deg, var(--a1), var(--a2)); box-shadow: 0 4px 14px -4px rgba(76,80,255,.6); }
  .primary:hover { filter: brightness(1.06); }
  .primary:disabled, .ghost:disabled { opacity: .45; cursor: default; filter: none; }
  .primary kbd { font: 600 10px/1 inherit; font-family: inherit; opacity: .8; padding: 3px 5px; border-radius: 5px; background: rgba(255,255,255,.2); }

  /* ---- toast ---- */
  .toast { position: fixed; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; max-width: min(520px, calc(100vw - 32px));
    padding: 10px 10px 10px 14px; border-radius: 12px; background: #18181b; color: #f4f4f5; box-shadow: 0 12px 32px -8px rgba(0,0,0,.45); animation: rise .16s ease-out; }
  :host([data-theme="dark"]) .toast { background: #f4f4f5; color: #18181b; }
  .toast.error { background: #b42318; color: #fff; }
  .toast .tmsg { display: flex; align-items: center; gap: 8px; }
  .toast .tmsg svg { color: #a78bfa; }
  .toast .tact { font-weight: 700; padding: 5px 10px; border-radius: 8px; background: rgba(127,127,140,.22); }
  .toast .tact:hover { background: rgba(127,127,140,.35); }

  @keyframes pop { from { opacity: 0; transform: scale(.92); } to { opacity: 1; transform: none; } }
  @keyframes rise { from { opacity: 0; translate: 0 6px; } to { opacity: 1; translate: 0 0; } }
  @keyframes shimmer { from { background-position: 200% 0; } to { background-position: -200% 0; } }
  @media (prefers-reduced-motion: reduce) { .pill, .panel, .toast { animation: none; transition: none; } .skeleton i { animation: none; } }
  `;

  // ---------------------------------------------------------------- DOM
  const host = document.createElement("prompt4dummies-overlay");
  host.style.cssText = "all:initial;position:fixed;top:0;left:0;width:0;height:0;z-index:2147483647;";
  const root = host.attachShadow({ mode: "closed" });

  // Chat sites run strict CSP / Trusted Types. Constructable stylesheets and a
  // Trusted Types policy keep the UI working even where inline <style> or
  // plain innerHTML would be refused. All markup here is our own constants.
  let ttPolicy = null;
  const setHTML = (el, html) => {
    try {
      el.innerHTML = html;
    } catch {
      ttPolicy ??= globalThis.trustedTypes?.createPolicy("prompt4dummies", { createHTML: (x) => x });
      el.innerHTML = ttPolicy.createHTML(html);
    }
  };
  let styled = false;
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    root.adoptedStyleSheets = [sheet];
    styled = true;
  } catch { /* fall back to a <style> element below */ }

  setHTML(root, `
    ${styled ? "" : `<style>${CSS}</style>`}
    <div class="wrap">
      <button class="pill" type="button" hidden aria-label="Squeeze this prompt">
        ${ICON_SQUEEZE}<span>Squeeze</span><span class="count">~0</span>
      </button>
      <div class="panel" role="dialog" aria-label="Prompt4Dummies" tabindex="-1" hidden>
        <div class="head">
          <div class="brand"><span class="logo">${ICON_SQUEEZE}</span>Squeeze</div>
          <div class="seg" role="radiogroup" aria-label="Strength">
            <button type="button" role="radio" data-s="light" title="Greetings, thanks and politeness only">Light</button>
            <button type="button" role="radio" data-s="balanced" title="Plus filler and wordy phrases">Balanced</button>
            <button type="button" role="radio" data-s="aggressive" title="Plus articles and hedges (telegraphic)">Max</button>
            <button type="button" role="radio" data-s="ai" title="Claude rewrites it (uses your API key)">${ICON_SPARK}AI</button>
          </div>
          <button class="x" type="button" aria-label="Close">${ICON_X}</button>
        </div>
        <div class="body">
          <div class="bodyhead">
            <span class="legend"><del>removed</del><ins>added</ins></span>
            <div class="views" role="group" aria-label="View">
              <button type="button" data-v="diff" aria-pressed="true">Changes</button>
              <button type="button" data-v="text" aria-pressed="false">Edit</button>
            </div>
          </div>
          <div class="skeleton" hidden><i></i><i></i><i></i><span></span></div>
          <div class="diff"></div>
          <textarea class="edit" spellcheck="true" hidden aria-label="Optimized prompt"></textarea>
        </div>
        <div class="note" hidden><span class="ntext"></span><button type="button" class="nbtn" hidden></button></div>
        <div class="foot">
          <div class="meter"><span class="bar"><i style="width:100%"></i></span><span class="nums"></span></div>
          <button class="btn ghost copy" type="button">Copy</button>
          <button class="btn primary apply" type="button">Replace <kbd>↵</kbd></button>
        </div>
      </div>
      <div class="toast" role="status" aria-live="polite" hidden><span class="tmsg"></span><button class="tact" type="button" hidden></button></div>
    </div>`);
  const $ = (s) => root.querySelector(s);
  const ui = {
    pill: $(".pill"), count: $(".pill .count"),
    panel: $(".panel"), seg: [...root.querySelectorAll(".seg button")], close: $(".x"),
    views: [...root.querySelectorAll(".views button")], skeleton: $(".skeleton"), skelText: $(".skeleton span"),
    diff: $(".diff"), edit: $(".edit"),
    note: $(".note"), noteText: $(".ntext"), noteBtn: $(".nbtn"),
    bar: $(".bar i"), nums: $(".nums"), copy: $(".copy"), apply: $(".apply"),
    toast: $(".toast"), toastMsg: $(".tmsg"), toastAct: $(".tact"),
  };
  const legend = $(".legend");
  const mount = () => {
    if (!host.isConnected) document.documentElement.appendChild(host);
  };
  mount();

  // ---------------------------------------------------------------- theme + geometry
  function parseRGB(c) {
    const m = c && c.match(/rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+))?/);
    return m ? { r: +m[1], g: +m[2], b: +m[3], a: m[4] === undefined ? 1 : +m[4] } : null;
  }
  function isDark(from) {
    for (let n = from; n && n.nodeType === 1; n = n.parentElement) {
      const c = parseRGB(getComputedStyle(n).backgroundColor);
      if (c && c.a > 0.5) return (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) / 255 < 0.45;
    }
    const html = document.documentElement;
    if (html.classList.contains("dark") || html.dataset.theme === "dark") return true;
    return matchMedia("(prefers-color-scheme: dark)").matches;
  }

  // The visible composer box (rounded, with a background or border) around the editable.
  const containerCache = new WeakMap();
  function containerOf(el) {
    if (containerCache.has(el)) return containerCache.get(el);
    const base = el.getBoundingClientRect();
    let best = el;
    let node = el;
    for (let i = 0; i < 8 && node.parentElement; i++) {
      node = node.parentElement;
      const r = node.getBoundingClientRect();
      if (r.width > base.width + 200 || r.height > base.height + 260) break;
      const cs = getComputedStyle(node);
      const radius = parseFloat(cs.borderTopLeftRadius) || 0;
      const bg = parseRGB(cs.backgroundColor);
      const framed = (bg && bg.a > 0.05) || parseFloat(cs.borderTopWidth) > 0 || cs.boxShadow !== "none";
      if (radius >= 8 && framed) best = node;
    }
    containerCache.set(el, best);
    return best;
  }
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ---------------------------------------------------------------- composer tracking
  let composer = null;
  let composerText = "";
  let panel = null; // open panel state

  function setComposer(el) {
    if (el === composer) return;
    composer = el;
    composerText = "";
    updateTheme();
    estimateSoon();
  }

  document.addEventListener(
    "focusin",
    (e) => {
      const el = E.editableFrom(e.composedPath()[0]);
      if (el && el.getBoundingClientRect().width >= 200) setComposer(el);
    },
    true,
  );
  document.addEventListener(
    "input",
    (e) => {
      if (composer && composer.contains(e.composedPath()[0])) estimateSoon();
    },
    true,
  );
  addEventListener("scroll", () => schedule(), { capture: true, passive: true });
  addEventListener("resize", () => schedule(), { passive: true });

  let estTimer = 0;
  let lastEstimated = null;
  function estimateSoon() {
    clearTimeout(estTimer);
    estTimer = setTimeout(async () => {
      if (!composer) return;
      composerText = E.readAll(composer);
      schedule();
      if (composerText === lastEstimated) return;
      lastEstimated = composerText;
      const res = await send({ type: "prompt4dummies:estimate", text: composerText });
      if (res && typeof res.tokens === "number") ui.count.textContent = `~${res.tokens.toLocaleString()}`;
    }, 250);
  }

  let rafId = 0;
  function schedule() {
    if (!rafId) rafId = requestAnimationFrame(() => {
      rafId = 0;
      layout();
    });
  }

  const ticker = setInterval(() => {
    if (!alive()) return teardown();
    mount();
    updateTheme();
    if (cfg.auto && (!composer || !E.isVisible(composer))) {
      const found = E.findComposer();
      if (found) setComposer(found);
    }
    if (composer) {
      const t = E.readAll(composer);
      if (t !== composerText) estimateSoon();
    }
    schedule();
  }, 600);

  function teardown() {
    clearInterval(ticker);
    host.remove();
  }

  function updateTheme() {
    const from = composer && composer.isConnected ? containerOf(composer) : document.body;
    host.dataset.theme = isDark(from) ? "dark" : "light";
  }
  updateTheme();

  function layout() {
    layoutPill();
    if (panel) layoutPanel();
  }

  function layoutPill() {
    const show =
      cfg.auto && !panel && composer && composer.isConnected && composerText.trim().length > 0 && E.isVisible(composer);
    if (!show) {
      ui.pill.hidden = true;
      return;
    }
    const r = containerOf(composer).getBoundingClientRect();
    if (r.bottom < 0 || r.top > innerHeight) {
      ui.pill.hidden = true;
      return;
    }
    ui.pill.hidden = false;
    const pw = ui.pill.offsetWidth;
    const ph = ui.pill.offsetHeight;
    let top = r.top - ph - 8;
    if (top < 8) top = r.bottom + 8;
    ui.pill.style.left = `${clamp(r.right - pw - 4, 8, innerWidth - pw - 8)}px`;
    ui.pill.style.top = `${clamp(top, 8, innerHeight - ph - 8)}px`;
  }

  function layoutPanel() {
    const el = panel.grab.el;
    const r = el.isConnected ? containerOf(el).getBoundingClientRect() : { left: 16, right: innerWidth - 16, top: innerHeight - 16, bottom: innerHeight - 16, width: innerWidth - 32 };
    const width = Math.min(innerWidth - 24, clamp(r.width, 420, 640));
    ui.panel.style.width = `${width}px`;
    const h = ui.panel.offsetHeight;
    let top = r.top - h - 10;
    if (top < 12) top = r.bottom + h + 22 < innerHeight ? r.bottom + 10 : 12;
    ui.panel.style.left = `${clamp(r.right - width, 12, innerWidth - width - 12)}px`;
    ui.panel.style.top = `${clamp(top, 12, Math.max(12, innerHeight - h - 12))}px`;
  }

  // ---------------------------------------------------------------- toast
  let toastTimer = 0;
  function toast(message, { action, error = false, ms } = {}) {
    clearTimeout(toastTimer);
    ui.toast.hidden = false;
    ui.toast.classList.toggle("error", error);
    setHTML(ui.toastMsg, error ? "" : ICON_SQUEEZE);
    ui.toastMsg.append(document.createTextNode(message));
    ui.toastAct.hidden = !action;
    ui.toastAct.onclick = null;
    if (action) {
      ui.toastAct.textContent = action.label;
      ui.toastAct.onclick = () => {
        ui.toast.hidden = true;
        action.fn();
      };
    }
    const anchor = composer && composer.isConnected && E.isVisible(composer) ? containerOf(composer).getBoundingClientRect() : null;
    const top = anchor && anchor.top > 80 ? anchor.top - 58 : innerHeight - 72;
    ui.toast.style.top = `${clamp(top, 12, innerHeight - 60)}px`;
    if (anchor) ui.toast.style.left = `${clamp(anchor.left + anchor.width / 2, 140, innerWidth - 140)}px`;
    else ui.toast.style.left = "50%";
    toastTimer = setTimeout(() => (ui.toast.hidden = true), ms ?? (action ? 7000 : error ? 6000 : 3500));
  }

  const fmtPct = (stats) => (stats.pct > 0 ? `−${stats.pct}%` : stats.pct < 0 ? `+${-stats.pct}%` : "±0%");

  // ---------------------------------------------------------------- panel
  function renderStrength() {
    for (const b of ui.seg) b.setAttribute("aria-checked", String(b.dataset.s === panel.strength));
  }
  function setView(v) {
    panel.view = v;
    for (const b of ui.views) b.setAttribute("aria-pressed", String(b.dataset.v === v));
    render();
    if (v === "text") ui.edit.focus();
  }

  function note(text, btn) {
    ui.note.hidden = !text;
    ui.noteText.textContent = text || "";
    ui.noteBtn.hidden = !btn;
    if (btn) {
      ui.noteBtn.textContent = btn.label;
      ui.noteBtn.onclick = btn.fn;
    }
  }

  function render() {
    if (!panel) return;
    const res = panel.result;
    ui.skeleton.hidden = !panel.loading;
    ui.skelText.textContent = panel.strength === "ai" ? "Claude is rewriting your prompt…" : "Squeezing…";
    ui.diff.hidden = panel.loading || panel.view !== "diff";
    legend.hidden = panel.loading || panel.view !== "diff" || !res || !res.diff || panel.edited != null || res.text === panel.grab.text;
    ui.edit.hidden = panel.loading || panel.view !== "text";
    ui.apply.disabled = ui.copy.disabled = panel.loading || !res;
    if (panel.loading || !res) {
      ui.nums.textContent = "";
      ui.bar.style.width = "100%";
      layoutPanel();
      return;
    }
    const finalText = panel.edited ?? res.text;
    // Changes view.
    ui.diff.textContent = "";
    if (panel.edited != null || !res.diff) {
      ui.diff.textContent = finalText;
    } else if (res.text === panel.grab.text) {
      ui.diff.textContent = res.text;
    } else {
      const frag = document.createDocumentFragment();
      for (const seg of res.diff) {
        const node = seg.t === "eq" ? document.createTextNode(seg.s) : document.createElement(seg.t);
        if (seg.t !== "eq") node.textContent = seg.s;
        frag.append(node);
      }
      ui.diff.append(frag);
    }
    if (ui.edit.value !== finalText && root.activeElement !== ui.edit) ui.edit.value = finalText;
    // Meter.
    const before = res.stats.before;
    const after = panel.editedTokens ?? res.stats.after;
    const pct = before ? Math.round(((before - after) / before) * 100) : 0;
    ui.bar.style.width = `${before ? clamp((after / before) * 100, 2, 100) : 100}%`;
    ui.nums.textContent = `${before.toLocaleString()} → ${after.toLocaleString()} tokens`;
    const b = document.createElement("b");
    b.textContent = fmtPct({ pct });
    if (pct <= 0) b.style.color = "var(--muted)";
    ui.nums.append(b);
    const eng = document.createElement("span");
    eng.className = "eng";
    eng.textContent = res.engine === "ai" ? "AI" : "Local";
    ui.nums.append(eng);
    // Notes.
    if (res.warning) {
      const needsKey = panel.strength === "ai" && !cfg.hasKey;
      note(needsKey ? "AI mode needs your Claude API key. Showing local compression for now." : res.warning,
        needsKey ? { label: "Add key", fn: () => send({ type: "prompt4dummies:openOptions" }) } : null);
    } else if (res.text === panel.grab.text) {
      note(panel.strength === "ai" ? "Already lean: Claude kept it as is." : "Already lean at this strength. Try Max or AI.");
    } else if (!panel.staleNote) {
      note("");
    }
    layoutPanel();
  }

  async function run() {
    const p = panel;
    const seq = ++p.seq;
    p.loading = true;
    p.edited = null;
    p.editedTokens = null;
    render();
    const res = await send({ type: "prompt4dummies:optimize", text: p.grab.text, strength: p.strength });
    if (panel !== p || seq !== p.seq) return;
    p.loading = false;
    if (!res || res.error) {
      p.result = null;
      note(res?.error || "The extension was updated or reloaded. Refresh this page to keep using it.");
      render();
      return;
    }
    p.result = res;
    render();
  }

  async function openPanel(grab) {
    await ready;
    if (panel) closePanel(false);
    panel = { grab, fullBefore: E.readAll(grab.el), strength: cfg.strength, view: "diff", result: null, loading: true, seq: 0, edited: null, staleNote: false };
    ui.pill.hidden = true;
    ui.toast.hidden = true;
    ui.panel.hidden = false;
    renderStrength();
    setView("diff");
    note(grab.scope === "selection" ? "Optimizing only the selected text." : "");
    panel.staleNote = grab.scope === "selection";
    ui.panel.focus({ preventScroll: true });
    run();
  }

  function closePanel(refocus = true) {
    if (!panel) return;
    const el = panel.grab.el;
    panel = null;
    ui.panel.hidden = true;
    if (refocus && el.isConnected) el.focus({ preventScroll: true });
    schedule();
  }

  async function report(status, { el, before, after, fullBefore, engine }) {
    estimateSoon(); // refresh the button's token count
    const stats = await send({ type: "prompt4dummies:estimatePair", before, after });
    const label = stats ? `Saved ~${Math.max(0, stats.saved).toLocaleString()} tokens (${fmtPct(stats)})` : "Prompt optimized";
    const undo = {
      label: "Undo",
      fn: async () => {
        const st = E.stateFor(el);
        if (!st) return;
        const s = await E.put(st, fullBefore);
        estimateSoon();
        toast(s === "inserted" ? "Restored your original prompt." : "Couldn't restore automatically. Press Ctrl+Z in the text box.", { error: s !== "inserted" });
      },
    };
    if (status === "inserted") {
      toast(label, { action: undo });
      send({ type: "prompt4dummies:commit", before, after, engine });
    } else if (status === "uncertain") {
      E.copyText(after);
      toast(`${label}. Check the text box; the result is also on your clipboard.`, { action: undo, ms: 9000 });
      send({ type: "prompt4dummies:commit", before, after, engine });
    } else {
      const ok = E.copyText(after);
      toast(ok ? "This text box can't be edited, so the result was copied to your clipboard." : "Couldn't insert or copy the result.", { error: !ok });
      if (ok) send({ type: "prompt4dummies:commit", before, after, engine });
    }
  }

  async function apply() {
    const p = panel;
    if (!p || !p.result || p.loading) return;
    const text = p.edited ?? p.result.text;
    const { el } = p.grab;
    if (!el.isConnected) {
      E.copyText(text);
      closePanel(false);
      toast("The text box went away, so the result was copied to your clipboard.");
      return;
    }
    if (E.readAll(el) !== p.fullBefore) {
      // The prompt changed while the panel was open: re-read and re-run.
      const g = E.stateFor(el);
      p.grab = g;
      p.fullBefore = g.text;
      p.staleNote = true;
      note("Your text changed, so the preview was refreshed. Review it and press Replace again.");
      run();
      return;
    }
    closePanel(false);
    const status = await E.put(p.grab, text);
    report(status, { el, before: p.grab.text, after: text, fullBefore: p.fullBefore, engine: p.result.engine });
  }

  function copyResult() {
    const p = panel;
    if (!p || !p.result) return;
    const text = p.edited ?? p.result.text;
    const ok = E.copyText(text);
    closePanel();
    toast(ok ? "Copied the optimized prompt." : "Couldn't copy to the clipboard.", { error: !ok });
    if (ok) send({ type: "prompt4dummies:commit", before: p.grab.text, after: text, engine: p.result.engine });
  }

  // ---------------------------------------------------------------- events
  // Keep the editor's focus and selection when the pill is pressed.
  ui.pill.addEventListener("pointerdown", (e) => e.preventDefault());
  ui.pill.addEventListener("click", () => {
    if (!composer) return;
    const focused = E.editableFrom(document.activeElement) === composer;
    openPanel(focused ? E.grab(composer) : E.stateFor(composer));
  });
  ui.close.addEventListener("click", () => closePanel());
  ui.apply.addEventListener("click", apply);
  ui.copy.addEventListener("click", copyResult);
  for (const b of ui.seg) {
    b.addEventListener("click", () => {
      if (!panel || panel.strength === b.dataset.s) return;
      panel.strength = b.dataset.s;
      cfg.strength = panel.strength;
      send({ type: "prompt4dummies:setStrength", strength: panel.strength });
      panel.staleNote = false;
      renderStrength();
      run();
    });
  }
  for (const b of ui.views) b.addEventListener("click", () => panel && setView(b.dataset.v));

  let editTimer = 0;
  ui.edit.addEventListener("input", () => {
    if (!panel) return;
    panel.edited = ui.edit.value;
    clearTimeout(editTimer);
    editTimer = setTimeout(async () => {
      const res = await send({ type: "prompt4dummies:estimate", text: ui.edit.value });
      if (panel && res) {
        panel.editedTokens = res.tokens;
        render();
      }
    }, 200);
  });

  ui.panel.addEventListener("keydown", (e) => {
    e.stopPropagation(); // don't let the chat app react to keys typed in the panel
    if (e.key === "Escape") {
      e.preventDefault();
      closePanel();
    } else if (e.key === "Enter" && (e.ctrlKey || e.metaKey || e.target.tagName !== "TEXTAREA") && !e.shiftKey && !e.isComposing) {
      if (e.target.tagName === "BUTTON" && !e.ctrlKey && !e.metaKey && e.target !== ui.apply) return; // let Enter press buttons
      e.preventDefault();
      apply();
    } else if (/^[1-4]$/.test(e.key) && e.target.tagName !== "TEXTAREA" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      ui.seg[Number(e.key) - 1].click();
    }
  });
  ui.panel.addEventListener("keyup", (e) => e.stopPropagation());
  ui.panel.addEventListener("keypress", (e) => e.stopPropagation());

  // Close the panel when clicking elsewhere on the page.
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (panel && !e.composedPath().includes(host)) closePanel(false);
    },
    true,
  );

  // ---------------------------------------------------------------- shortcut / context menu entry
  async function trigger({ selectionText = "" } = {}) {
    await ready;
    let g = E.grab();
    if (!g && composer && composer.isConnected && E.isVisible(composer)) g = E.stateFor(composer);
    if (g && g.text.trim()) {
      setComposer(g.el);
      if (!cfg.applyInstantly) return openPanel(g), "panel";
      if (cfg.strength === "ai") toast("Claude is rewriting your prompt…", { ms: 60000 });
      const res = await send({ type: "prompt4dummies:optimize", text: g.text });
      if (!res || res.error) return toast(res?.error || "The extension was reloaded. Refresh this page.", { error: true }), "error";
      if (res.text === g.text) return toast("Already lean: nothing safe to cut."), "lean";
      const fullBefore = E.readAll(g.el);
      const status = await E.put(g, res.text);
      report(status, { el: g.el, before: g.text, after: res.text, fullBefore, engine: res.engine });
      if (res.warning) setTimeout(() => toast(res.warning, { error: true }), 3600);
      return status;
    }
    if (g) return toast("The text box is empty.", { error: true }), "empty";
    const sel = (window.getSelection()?.toString() || selectionText || "").trim();
    if (sel) {
      const res = await send({ type: "prompt4dummies:optimize", text: sel });
      if (!res || res.error) return toast(res?.error || "The extension was reloaded. Refresh this page.", { error: true }), "error";
      const ok = E.copyText(res.text);
      toast(ok ? `Copied the optimized text (${fmtPct(res.stats)} tokens).` : "Couldn't copy to the clipboard.", { error: !ok });
      if (ok) send({ type: "prompt4dummies:commit", before: sel, after: res.text, engine: res.engine });
      return ok ? "copied" : "error";
    }
    toast("Click into a text box (or select some text) first.", { error: true });
    return "nothing";
  }

  globalThis.__prompt4dummiesOverlay = {
    trigger,
    // Small read-only snapshot for the automated end-to-end test.
    inspect: () => ({
      auto: cfg.auto,
      pill: ui.pill.hidden ? null : ui.pill.getBoundingClientRect().toJSON(),
      count: ui.count.textContent,
      panel: panel
        ? { loading: panel.loading, strength: panel.strength, diffHTML: ui.diff.innerHTML, nums: ui.nums.textContent, note: ui.note.hidden ? "" : ui.noteText.textContent, rect: ui.panel.getBoundingClientRect().toJSON() }
        : null,
      toast: ui.toast.hidden ? "" : ui.toast.textContent,
      toastAction: ui.toast.hidden || ui.toastAct.hidden ? null : ui.toastAct.getBoundingClientRect().toJSON(),
      applyButton: panel ? ui.apply.getBoundingClientRect().toJSON() : null,
      theme: host.dataset.theme,
    }),
  };
})();
