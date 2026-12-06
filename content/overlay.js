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
    --face: #c0c0c0; --hi: #ffffff; --light: #dfdfdf; --lo: #808080; --dk: #0a0a0a;
    --yellow: #ffd400; --yellow-dk: #e0a800; --paper: #fff7b0; --rule: #9cc3e6; --margin: #e5605a;
    --fg: #111; --muted: #4a4a4a; --good: #006b2e;
    --del-bg: #ffd0d0; --del-fg: #b00000; --ins-bg: #b8f0b0; --ins-fg: #00552a;
    --raised: inset -1px -1px var(--dk), inset 1px 1px var(--hi), inset -2px -2px var(--lo), inset 2px 2px var(--light);
    --pressed: inset -1px -1px var(--hi), inset 1px 1px var(--dk), inset -2px -2px var(--light), inset 2px 2px var(--lo);
    --sunken: inset -1px -1px var(--hi), inset 1px 1px var(--lo), inset -2px -2px var(--light), inset 2px 2px var(--dk);
    --window: inset -1px -1px var(--dk), inset 1px 1px var(--light), inset -2px -2px var(--lo), inset 2px 2px var(--hi);
    --hand: "Comic Sans MS", "Comic Neue", "Chalkboard SE", "Segoe Print", cursive;
    --notebook:
      linear-gradient(to right, transparent 27px, var(--margin) 27px, var(--margin) 28px, transparent 28px),
      repeating-linear-gradient(to bottom, transparent 0 19px, var(--rule) 19px 20px),
      var(--paper);
    font: 12px/1.4 Tahoma, "MS Sans Serif", "Microsoft Sans Serif", Geneva, Verdana, sans-serif;
    color: var(--fg);
  }
  svg { width: 16px; height: 16px; display: block; flex: none; }
  button { font: inherit; color: inherit; cursor: pointer; border: 0; background: none; padding: 0; }
  button:focus-visible { outline: 1px dotted var(--dk); outline-offset: -4px; }
  textarea:focus-visible { outline: none; }

  /* ---- pill: a chunky yellow Win95 button ---- */
  .pill {
    position: fixed; display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 4px 0 8px;
    color: var(--dk); font-weight: 700; font-size: 12px; white-space: nowrap;
    background: var(--yellow); box-shadow: 0 0 0 1px var(--dk), var(--raised), 3px 3px 0 1px rgba(0,0,0,.35);
    animation: pop .12s steps(3);
  }
  .pill:active { box-shadow: 0 0 0 1px var(--dk), var(--pressed); padding: 1px 3px 0 9px; }
  .pill svg { width: 14px; height: 14px; }
  .pill .count { background: var(--hi); box-shadow: var(--sunken); padding: 1px 6px; font-weight: 400; font-variant-numeric: tabular-nums; font-size: 11px; }
  .pill[hidden], .panel[hidden], .toast[hidden], [hidden] { display: none !important; }

  /* ---- panel: a Win95 window ---- */
  .panel {
    position: fixed; display: flex; flex-direction: column; max-height: min(480px, calc(100vh - 24px));
    background: var(--face); color: var(--fg); padding: 3px;
    box-shadow: var(--window), 5px 5px 0 rgba(0,0,0,.35); overflow: hidden; animation: pop .12s steps(3); outline: none;
  }
  .head {
    display: flex; align-items: center; gap: 6px; height: 24px; padding: 0 3px 0 4px; flex: none;
    background: linear-gradient(90deg, #000 0%, #2b2b2b 100%); color: var(--yellow); user-select: none;
  }
  .brand { display: flex; align-items: center; gap: 6px; font-weight: 700; font-size: 12px; margin-right: auto; white-space: nowrap; }
  .logo { width: 16px; height: 16px; display: grid; place-items: center; color: var(--dk); background: var(--yellow); border: 1px solid var(--dk); }
  .logo svg { width: 11px; height: 11px; }
  .x { width: 18px; height: 16px; display: grid; place-items: center; color: var(--dk); background: var(--face); box-shadow: var(--raised); }
  .x:active { box-shadow: var(--pressed); }
  .x svg { width: 10px; height: 10px; }
  .x svg path { stroke-width: 3.2; stroke-linecap: square; }

  .tools { display: flex; align-items: center; gap: 8px; padding: 6px 6px 2px; flex: none; }
  .tools .lbl { font-size: 11px; color: var(--muted); }
  .seg { display: inline-flex; gap: 3px; }
  .seg button { height: 24px; padding: 0 10px; font-size: 12px; color: var(--dk); background: var(--face); box-shadow: var(--raised); display: inline-flex; align-items: center; gap: 4px; }
  .seg button[aria-checked="true"] {
    box-shadow: var(--pressed); font-weight: 700;
    background: repeating-conic-gradient(var(--yellow) 0 25%, #ffe866 0 50%) 0 0 / 2px 2px;
  }
  .seg button svg { width: 12px; height: 12px; }

  .body { padding: 6px 6px 8px; overflow: auto; min-height: 72px; }
  .bodyhead { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
  .legend { display: inline-flex; gap: 6px; font-size: 11px; }
  .legend del, .legend ins { padding: 0 5px !important; }
  .views { display: inline-flex; gap: 2px; }
  .views button { font-size: 11px; padding: 2px 8px; color: var(--dk); background: var(--face); box-shadow: var(--raised); }
  .views button[aria-pressed="true"] { box-shadow: var(--pressed); background: var(--yellow); font-weight: 700; }
  .diff, .edit {
    background: var(--notebook); background-attachment: local; background-position: 0 0, 0 6px, 0 0;
    box-shadow: var(--sunken); padding: 6px 8px 6px 34px; font: 14px/20px var(--hand); color: var(--fg);
  }
  .diff { white-space: pre-wrap; word-break: break-word; }
  .diff del, .legend del { text-decoration: line-through; text-decoration-thickness: 2px; color: var(--del-fg); background: var(--del-bg); padding: 0 1px; }
  .diff ins, .legend ins { text-decoration: none; color: var(--ins-fg); background: var(--ins-bg); padding: 0 1px; font-weight: 700; }
  .legend del, .legend ins { font-family: inherit; }
  .edit { width: 100%; min-height: 120px; resize: vertical; border: 0; display: block; }
  /* Loading: a Win95 progress bar that keeps filling */
  .skeleton { display: grid; gap: 8px; padding: 10px; background: var(--hi); box-shadow: var(--sunken); }
  .skeleton i { display: block; height: 16px; box-shadow: var(--sunken);
    background: repeating-linear-gradient(90deg, var(--yellow-dk) 0 7px, transparent 7px 9px) 3px 3px / 0% 10px no-repeat;
    animation: fill 1.4s steps(14) infinite; }
  .skeleton i:nth-child(2), .skeleton i:nth-child(3) { display: none; }
  .skeleton span { font-size: 12px; color: var(--muted); }

  .note { margin: 0 6px 6px; padding: 5px 8px; background: #ffffe1; color: #000; border: 1px solid var(--dk); font-size: 12px; display: flex; gap: 8px; align-items: center; justify-content: space-between; }
  .note button { font-weight: 700; text-decoration: underline; white-space: nowrap; }

  .foot { display: flex; align-items: center; gap: 6px; padding: 6px; flex: none; border-top: 1px solid var(--lo); box-shadow: inset 0 1px 0 var(--hi); }
  .meter { display: flex; align-items: center; gap: 8px; margin-right: auto; min-width: 0; }
  .bar { width: 80px; height: 16px; padding: 3px; background: var(--hi); box-shadow: var(--sunken); overflow: hidden; flex: none; }
  .bar i { display: block; height: 100%; background: repeating-linear-gradient(90deg, var(--yellow-dk) 0 7px, transparent 7px 9px); transition: width .3s steps(6); }
  .nums { font-size: 11px; color: var(--muted); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nums b { color: var(--dk); background: var(--yellow); border: 1px solid var(--dk); padding: 0 4px; font-weight: 700; margin-left: 4px; }
  .nums .eng { margin-left: 6px; padding: 0 5px; background: var(--hi); box-shadow: var(--sunken); font-size: 10px; text-transform: uppercase; }
  .btn { min-width: 75px; height: 24px; padding: 0 10px; font-size: 12px; display: inline-flex; align-items: center; justify-content: center; gap: 6px; white-space: nowrap; color: var(--dk); background: var(--face); box-shadow: var(--raised); }
  .btn:active:not(:disabled) { box-shadow: var(--pressed); }
  .primary { background: var(--yellow); font-weight: 700; box-shadow: 0 0 0 1px var(--dk), var(--raised); }
  .primary:active:not(:disabled) { box-shadow: 0 0 0 1px var(--dk), var(--pressed); }
  .primary:disabled, .ghost:disabled { color: var(--lo); text-shadow: 1px 1px 0 var(--hi); cursor: default; }
  .primary kbd { font: 10px/1 inherit; font-family: inherit; padding: 1px 4px; background: var(--face); box-shadow: var(--raised); font-weight: 400; }

  /* ---- toast: a tooltip-yellow balloon; errors are a little Win95 dialog ---- */
  .toast { position: fixed; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 12px; max-width: min(520px, calc(100vw - 32px));
    padding: 6px 6px 6px 10px; background: #ffffe1; color: #000; border: 1px solid var(--dk); box-shadow: 3px 3px 0 rgba(0,0,0,.35); animation: pop .12s steps(3); }
  .toast.error { background: var(--face); box-shadow: var(--window), 3px 3px 0 rgba(0,0,0,.35); border: 0; padding: 8px 8px 8px 10px; }
  .toast.error .tmsg::before { content: "!"; display: grid; place-items: center; flex: none; width: 18px; height: 18px; border-radius: 50%; background: #c00000; color: #fff; font-weight: 700; }
  .toast .tmsg { display: flex; align-items: center; gap: 8px; }
  .toast .tmsg svg { width: 12px; height: 12px; padding: 2px; color: var(--dk); background: var(--yellow); border: 1px solid var(--dk); box-sizing: content-box; }
  .toast .tact { min-width: 60px; padding: 3px 10px; color: var(--dk); background: var(--face); box-shadow: var(--raised); }
  .toast .tact:active { box-shadow: var(--pressed); }

  @keyframes pop { from { opacity: 0; scale: .94; } to { opacity: 1; scale: 1; } }
  @keyframes fill { to { background-size: calc(100% - 6px) 10px; } }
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
          <div class="brand"><span class="logo">${ICON_SQUEEZE}</span>Prompt4Dummies.exe - Squeeze</div>
          <button class="x" type="button" aria-label="Close">${ICON_X}</button>
        </div>
        <div class="tools">
          <span class="lbl">Strength:</span>
          <div class="seg" role="radiogroup" aria-label="Strength">
            <button type="button" role="radio" data-s="light" title="Greetings, thanks and politeness only">Light</button>
            <button type="button" role="radio" data-s="balanced" title="Plus filler and wordy phrases">Balanced</button>
            <button type="button" role="radio" data-s="aggressive" title="Plus hedges, intensifiers and asides">Max</button>
            <button type="button" role="radio" data-s="ai" title="Claude rewrites it (uses your API key)">${ICON_SPARK}AI</button>
          </div>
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
