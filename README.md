# Prompt4Dummies

**Your prompts, minus the fluff.** A Chrome extension that trims greetings, filler and hedging from what you type into ChatGPT, Claude and co. You get the same answer for fewer tokens.

<p align="center">
  <img src="docs/panel-light.png" alt="The Squeeze panel over a chat box, with removed words struck through and a 33 to 9 token count (−73%)" width="780">
</p>

> **hey!! so basically i was wondering if you could pls help me write a python script that reads a csv file and stuff lol thanks in advance!!**
>
> becomes **Write a python script that reads a csv file** (33 → 9 tokens, −73%)

## One click, right where you type

A **Squeeze** button sits above the message box with a live token count. Click it to see exactly what gets cut, then press **Replace** (and **Undo** if you change your mind).

<p align="center">
  <img src="docs/before-after.png" alt="Before: the rambling prompt with a Squeeze button showing about 33 tokens. After: the trimmed prompt, a 'Saved ~24 tokens' toast with Undo, and the button now showing about 9." width="780">
</p>

Works on **ChatGPT, Claude, Gemini, Perplexity, DeepSeek, Grok, Copilot and Le Chat**, in light and dark themes:

<p align="center">
  <img src="docs/panel-dark.png" alt="The same Squeeze panel on a dark-themed chat page" width="780">
</p>

Anywhere else, select text and press **Alt+Shift+P**, or right-click and choose **Squeeze prompt**.

## Pick how hard to squeeze

| | What goes |
|---|---|
| **Light** | Greetings, thanks, sign-offs, apologies, "please", and wrappers like "Is there any way you could…" or "If you could X, that would be great" |
| **Balanced** | Plus filler (basically, lol, tbh), wordy phrases ("in order to" → "to"), text-speak, repeated sentences, and roundabout asks: "help me write X for me" → "Write X", "do you know why it crashes" → "Why does it crash?", "I need to write an email… can you write it?" → "Write an email…" |
| **Max** | Plus intensifiers, hedges ("I think") and soft asides ("if possible", "What do you think?") |
| **AI** | Claude rewrites the prompt using your own API key |

The local engine leaves code blocks, quotes, URLs, emails and file paths untouched, and "What can you do?" stays a question.

## Popup and history

Paste anything into the toolbar popup to squeeze it there. Recent prompts and your running total of tokens saved are kept in your browser.

<p align="center">
  <img src="docs/popup.png" alt="The toolbar popup: the Squeeze tab with a −48% result, and the History tab with a saved prompt" width="700">
</p>

## Settings

Choose a default strength, turn the button on or off per site, skip the preview with "Replace instantly", or add a Claude API key for AI rewrites.

<p align="center">
  <img src="docs/options.png" alt="The settings page: how-to steps, strength picker with live preview, per-site toggles, Claude API key and privacy options" width="560">
</p>

## Private by default

Local squeezing runs entirely in your browser and sends nothing anywhere. AI mode sends your prompt only to `api.anthropic.com`, with a key that stays in this browser profile. The extension reads only the message box on the chat sites above, and other pages only when you use the shortcut, the right-click menu or the popup. Full details: [privacy policy](PRIVACY.md).

## Install

Not on the Chrome Web Store yet. Download or clone this repo, open `chrome://extensions`, turn on **Developer mode** and choose **Load unpacked**.

<details>
<summary><b>Development</b></summary>

No build step and no dependencies.

```sh
npm test                           # unit tests
npm run bench                      # token savings per strength on 30 real-world prompts
npm run e2e                        # end-to-end run in headless Chrome (needs openssl)
npm run e2e -- --shots shots       # same, saving screenshots
python tools/make_icons.py         # regenerate icons (needs Pillow)
python tools/store_assets.py       # Web Store zip, screenshots, promo tile into store/ (after e2e --shots store/raw)
```

The e2e run loads the extension and drives the popup and settings page. It also checks text replacement in plain, React, contenteditable and ProseMirror editors. Then it squeezes prompts on ChatGPT- and Claude-style pages served at the real origins, including under a strict CSP with Trusted Types.

| Path | What |
|---|---|
| `manifest.json` | MV3 manifest |
| `background.js` | Message hub, shortcut and right-click menu |
| `content/editor.js` | Reads and replaces text in any text box or rich editor |
| `content/overlay.js` | Squeeze button, preview panel and toasts (closed shadow DOM) |
| `lib/compressor.js` | Local rule engine and token estimate |
| `lib/diff.js` | Word-level diff for the preview |
| `lib/ai.js` | Claude API call |
| `lib/optimize.js` | Settings, engine choice with fallback, history and stats |
| `lib/sites.js` | Supported chat sites |
| `popup/`, `options/`, `ui/` | Popup, settings page, shared styles |
| `docs/` | README images |

</details>
