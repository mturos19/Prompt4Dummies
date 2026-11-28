# Prompt4Dummies

A Chrome extension that squeezes rambling, sloppy prompts into lean ones: fewer tokens, same answer.

> "hey chatgpt!! so basically i was wondering if you could pls help me write a python script that reads a csv file and stuff lol thanks in advance!!"
>
> → "Help me write a python script that reads a csv file" (≈33 → 11 tokens, −67%)

## Install

1. Open `chrome://extensions` and turn on **Developer mode** (top right).
2. Click **Load unpacked** and pick this folder.
3. Pin the icon from the puzzle-piece menu.

## Use

**In ChatGPT, Claude, Gemini, Perplexity, DeepSeek, Grok, Copilot and Le Chat:** start typing and a **Squeeze** button with a live token count appears above the message box. Click it to open the preview panel:

- **Removed words** are struck through in red and **rewrites** are shown in green. Switch to **Edit** to tweak the result.
- **Strength:** Light / Balanced / Max / AI (keys **1** to **4**).
- **Replace** (or **Enter**) puts the result in the message box. The confirmation toast has **Undo**. **Copy** copies the result instead, and **Esc** closes the panel.
- To squeeze only part of the prompt, select it first.

**In any other text box:** press **Alt+Shift+P** or right-click → **Squeeze prompt**. You get the same panel, anchored to that box. On selected page text, the lean version is copied to the clipboard.

**Toolbar popup:**
- Paste text, or let it load what you typed in the chat tab.
- Press **Ctrl+Enter**, review the diff, then **Copy** or **Insert** it back into the page.
- The **History** tab keeps your recent prompts (local only), and the header shows your total tokens saved.

Settings (gear icon) set the default strength, per-site button toggles, "Replace instantly" (skip the preview), the Claude API key and model, and history/privacy. The shortcut can be changed at `chrome://extensions/shortcuts`.

## Strengths

| | Removes |
|---|---|
| **Light** | Greetings, thanks and sign-offs, "please", request wrappers ("Could you…" → imperative) |
| **Balanced** | All of Light, plus filler (basically, lol, tbh…), question preambles, wordy phrases ("in order to" → "to"), text-speak ("w/o", "bc"), repeated sentences, invisible characters |
| **Max** | All of Balanced, plus articles, intensifiers, hedges ("I think") and markdown emphasis, for a telegraphic style |
| **AI** | Claude rewrites the prompt with your API key (each rewrite is a small paid call; falls back to Local on any error) |

The local engine never touches code blocks, inline code, quoted strings, URLs, emails or file paths. It only strips request wrappers at the start of a sentence, so "What can you do?" stays as it is. Token counts are estimates, typically within 10–20% for English.

AI mode defaults to Claude Opus 5.5 at low effort (Sonnet 5.5 and Haiku 5.5 are cheaper options), with the API's server-side refusal fallback enabled where the model supports it.

## Privacy

Local mode sends nothing anywhere. The API key and history live in `chrome.storage.local` in this browser profile, and the key is sent only to `api.anthropic.com`. The extension reads the message box on the listed chat sites, and any other page only when you use the shortcut, the menu or the popup (`activeTab`).

## Develop

No build step and no dependencies.

```sh
npm test                    # unit tests: compressor, diff, API client, manifest/site list
npm run e2e                 # loads the extension in headless Chrome (see below)
python tools/make_icons.py  # regenerate icons (needs Pillow)
```

`npm run e2e` (needs Chrome, network access and `openssl`) does three things:
- Loads the extension and checks the popup and options page.
- Tests the text-replacement code against a textarea, a React textarea, contenteditable and ProseMirror.
- Serves ChatGPT- and Claude-style pages at the real `https://chatgpt.com` and `https://claude.ai` origins, the Claude one under a lockdown CSP with Trusted Types. It then types into them, clicks Squeeze, presses Replace and Undo, and exercises strength keys, selection-only squeezing, instant mode and per-site toggles.

Add `--shots <dir>` to save screenshots.

| Path | What |
|---|---|
| `manifest.json` | MV3 manifest |
| `background.js` | Message hub, shortcut and right-click menu |
| `content/editor.js` | Reads and replaces text in any text box or rich editor |
| `content/overlay.js` | In-page Squeeze button, preview panel and toasts (closed shadow DOM) |
| `lib/compressor.js` | Local rule engine + token estimate |
| `lib/diff.js` | Word-level diff for the preview |
| `lib/ai.js` | Claude API call |
| `lib/optimize.js` | Settings, engine selection with fallback, history and stats |
| `lib/sites.js` | Supported chat sites |
| `popup/`, `options/`, `ui/` | Popup, settings page, shared styles |
