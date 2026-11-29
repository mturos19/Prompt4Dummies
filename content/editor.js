// Content-script helpers for reading and replacing text in a page's text box.
// Classic script (content scripts can't be ES modules). Loaded by the manifest
// on AI chat sites and injected on demand elsewhere; the guard makes repeat
// injection a no-op. Exposes globalThis.__prompt4dummiesEditor in the extension's
// isolated world only, never to the page.
(() => {
  if (globalThis.__prompt4dummiesEditor) return;

  const TEXT_INPUT_TYPES = ["text", "search", "url", "email", ""];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => s.replace(/\s+/g, " ").trim();

  function isField(el) {
    return (
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement && TEXT_INPUT_TYPES.includes((el.getAttribute("type") || "").toLowerCase()))
    );
  }

  /** The editable element for `el`: the field itself, or the contenteditable host. */
  function editableFrom(el) {
    if (!el) return null;
    if (isField(el)) return el.readOnly || el.disabled ? null : el;
    if (el.isContentEditable) {
      let host = el;
      while (host.parentElement && host.parentElement.isContentEditable) host = host.parentElement;
      return host;
    }
    return null;
  }

  function deepActiveElement() {
    let el = document.activeElement;
    while (el && el.shadowRoot && el.shadowRoot.activeElement) el = el.shadowRoot.activeElement;
    return el;
  }

  function isVisible(el) {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && Number(cs.opacity) > 0.05;
  }

  // Known chat composers first, then generic candidates.
  const COMPOSER_SELECTORS = [
    'div#prompt-textarea[contenteditable="true"]', // ChatGPT
    "textarea#prompt-textarea",
    'div.ProseMirror[contenteditable="true"]', // Claude, ChatGPT, many others
    '.ql-editor[contenteditable="true"]', // Gemini (Quill)
    'div[data-lexical-editor="true"][contenteditable="true"]', // Lexical (Perplexity, ...)
    "textarea#chat-input",
    'div[contenteditable="true"][role="textbox"]',
    "textarea",
  ];

  /** The chat composer: the focused large text box, else the lowest visible match. */
  function findComposer() {
    const focused = editableFrom(deepActiveElement());
    if (focused && isVisible(focused) && focused.getBoundingClientRect().width >= 200) return focused;
    for (const sel of COMPOSER_SELECTORS) {
      let best = null;
      let bestBottom = -Infinity;
      for (const node of document.querySelectorAll(sel)) {
        const el = editableFrom(node);
        if (!el || !isVisible(el)) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 200) continue;
        if (r.bottom > bestBottom) {
          best = el;
          bestBottom = r.bottom;
        }
      }
      if (best) return best;
    }
    return null;
  }

  function readAll(el) {
    if (!el) return "";
    return isField(el) ? el.value : el.innerText;
  }

  /** State that targets the whole content of `el`. */
  function stateFor(el) {
    const ed = editableFrom(el);
    if (!ed) return null;
    return isField(ed)
      ? { kind: "field", el: ed, scope: "all", start: 0, end: ed.value.length, text: ed.value }
      : { kind: "rich", el: ed, scope: "all", range: null, text: ed.innerText };
  }

  /**
   * Read the text to optimize from `el` (default: the focused text box):
   * the selection inside it if there is one, otherwise everything.
   * Returns null when there is no editable element.
   */
  function grab(el) {
    const ed = editableFrom(el || deepActiveElement());
    if (!ed) return null;
    if (isField(ed)) {
      const start = ed.selectionStart ?? 0;
      const end = ed.selectionEnd ?? ed.value.length;
      const focused = deepActiveElement() === ed;
      if (focused && end > start) {
        return { kind: "field", el: ed, scope: "selection", start, end, text: ed.value.slice(start, end) };
      }
      return stateFor(ed);
    }
    const sel = window.getSelection();
    if (sel && sel.rangeCount && !sel.isCollapsed && ed.contains(sel.anchorNode) && ed.contains(sel.focusNode)) {
      const text = sel.toString();
      if (norm(text) !== norm(ed.innerText)) {
        return { kind: "rich", el: ed, scope: "selection", range: sel.getRangeAt(0).cloneRange(), text };
      }
    }
    return stateFor(ed);
  }

  /**
   * Replace the text described by `state` with `text`, so the page's editor
   * notices (React/Vue state, ProseMirror, Lexical, Quill, Slate...).
   * @returns {Promise<"inserted"|"uncertain"|"failed">}
   *   uncertain: the editor accepted input but its content doesn't match exactly.
   */
  async function put(state, text) {
    const el = state && state.el;
    if (!el || !el.isConnected) return "failed";
    el.focus({ preventScroll: true });

    if (state.kind === "field") {
      const before = el.value;
      const start = state.scope === "selection" ? Math.min(state.start, before.length) : 0;
      const end = state.scope === "selection" ? Math.min(state.end, before.length) : before.length;
      const expected = before.slice(0, start) + text + before.slice(end);
      el.setSelectionRange(start, end);
      let ok = false;
      try { ok = document.execCommand("insertText", false, text); } catch { ok = false; }
      if (!ok || el.value !== expected) {
        // Native setter so framework-controlled inputs (React) pick up the change.
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        Object.getOwnPropertyDescriptor(proto, "value").set.call(el, expected);
        el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText", data: text }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
        try { el.setSelectionRange(start + text.length, start + text.length); } catch { /* some inputs disallow it */ }
      }
      return el.value === expected ? "inserted" : "failed";
    }

    // Rich editor (contenteditable).
    const sel = window.getSelection();
    let range = state.scope === "selection" ? state.range : null;
    if (!range || !el.contains(range.startContainer) || !el.contains(range.endContainer)) {
      range = document.createRange();
      range.selectNodeContents(el);
    }
    sel.removeAllRanges();
    sel.addRange(range);
    const beforeText = el.innerText;
    // Editors sync their selection on "selectionchange", which fires
    // asynchronously; let it land before pasting over the selection.
    await wait(60);

    // 1) Synthetic paste: rich editors handle it themselves, newlines included.
    let handled = false;
    try {
      const dt = new DataTransfer();
      dt.setData("text/plain", text);
      const anchor = sel.anchorNode;
      const target = anchor && anchor.nodeType === 1 ? anchor : anchor?.parentElement;
      const ev = new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true, composed: true });
      (target && el.contains(target) ? target : el).dispatchEvent(ev);
      handled = ev.defaultPrevented;
    } catch { handled = false; }

    // 2) Plain contenteditable: the browser's own insert (keeps native undo).
    if (!handled) {
      try { document.execCommand("insertText", false, text); } catch { /* ignore */ }
    }

    await wait(60); // editors may render on the next tick
    // Leave the caret after the new text (some editors keep the pasted text selected).
    const now = window.getSelection();
    // Only if the editor still has focus: moving a selection into a
    // contenteditable focuses it, which would steal focus from e.g. our panel.
    const stillFocused = el === document.activeElement || el.contains(document.activeElement);
    if (stillFocused && now && now.rangeCount && !now.isCollapsed && el.contains(now.focusNode)) now.collapseToEnd();
    const after = el.innerText;
    if (state.scope === "all") {
      if (norm(after) === norm(text)) return "inserted";
      return after !== beforeText ? "uncertain" : "failed";
    }
    return after !== beforeText || norm(state.text) === norm(text) ? "inserted" : "failed";
  }

  /** Copy text to the clipboard from a content script. */
  function copyText(text) {
    let ok = false;
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:-1000px;left:0;opacity:0;";
      (document.body || document.documentElement).appendChild(ta);
      const prev = deepActiveElement();
      ta.select();
      ok = document.execCommand("copy");
      ta.remove();
      prev?.focus?.({ preventScroll: true });
    } catch { ok = false; }
    if (!ok && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
      ok = true;
    }
    return ok;
  }

  globalThis.__prompt4dummiesEditor = { editableFrom, findComposer, isVisible, readAll, stateFor, grab, put, copyText };
})();
