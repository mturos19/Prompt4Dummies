# Chrome Web Store listing

Copy each block into the matching field of the Developer Dashboard.

## Store listing tab

**Name:** Prompt4Dummies (from the manifest)

**Summary** (from the manifest, 132 characters max):
Turn rambling, sloppy text into a lean prompt that uses fewer tokens. One-click Squeeze button in ChatGPT, Claude, Gemini and more.

**Category:** Productivity → Tools

**Language:** English

**Description:**

```
Your prompts, minus the fluff.

Prompt4Dummies trims greetings, filler and hedging from what you type into ChatGPT, Claude and other AI chats. You get the same answer for fewer tokens.

"hey!! so basically i was wondering if you could pls help me write a python script that reads a csv file and stuff lol thanks in advance!!"
becomes
"Write a python script that reads a csv file" (33 → 9 tokens, −73%)

ONE CLICK, RIGHT WHERE YOU TYPE
A Squeeze button sits above the message box with a live token count. Click it to see exactly what gets cut, then press Replace. Changed your mind? Undo.

WORKS ON
ChatGPT, Claude, Gemini, Perplexity, DeepSeek, Grok, Copilot and Le Chat, in light and dark themes. Anywhere else: select text and press Alt+Shift+P, or right-click → Squeeze prompt.

PICK HOW HARD TO SQUEEZE
• Light: greetings, thanks, sign-offs, apologies and "please".
• Balanced: also filler (basically, lol, tbh), wordy phrases ("in order to" → "to") and roundabout asks ("do you know why it crashes" → "Why does it crash?").
• Max: also hedges ("I think"), intensifiers and soft asides.
• AI: Claude rewrites the prompt with your own API key.

Code blocks, quotes, URLs, emails and file paths are never touched.

POPUP AND HISTORY
Paste anything into the toolbar popup to squeeze it there. Your recent prompts and the total tokens saved stay in your browser.

PRIVATE BY DEFAULT
Local squeezing runs entirely in your browser and sends nothing anywhere. No account, no servers, no analytics. AI mode sends your prompt only to Anthropic's API, with a key that stays in your browser.

Free and open source: https://github.com/mturos19/Prompt4Dummies
```

**Graphics:**
- Store icon: `store-icon.png` (128×128, 96×96 artwork with transparent padding)
- Screenshots: `screenshot-1.png` to `screenshot-5.png` (1280×800)
- Small promo tile: `promo-small.png` (440×280)

**Homepage URL:** https://github.com/mturos19/Prompt4Dummies

**Support URL:** https://github.com/mturos19/Prompt4Dummies/issues

## Privacy tab

**Single purpose:**
Shortens prompts typed into AI chat sites by removing filler words, so the same request uses fewer tokens.

**Permission justifications:**

| Permission | Justification |
|---|---|
| `storage` | Saves the user's settings, recent prompts, token-saved counter and optional Claude API key in the browser. |
| `contextMenus` | Adds a "Squeeze prompt" item to the right-click menu for selected or editable text. |
| `activeTab` | Reads and replaces text in the current tab only when the user presses the shortcut, uses the right-click menu or the popup. |
| `scripting` | Injects the text-replacement script into the active tab after one of those user actions, on sites without the built-in button. |
| `clipboardWrite` | The Copy button copies the shortened prompt to the clipboard. |
| Host permission `https://api.anthropic.com/*` | Optional AI rewrite mode sends the prompt to Anthropic's API with the user's own key. Used only when the user picks AI. |
| Content scripts on chatgpt.com, claude.ai, gemini.google.com, perplexity.ai, chat.deepseek.com, grok.com, copilot.microsoft.com, chat.mistral.ai | Show the Squeeze button and live token count above the message box on these AI chat sites, and replace the text when the user clicks Replace. |

**Are you using remote code?** No. All JavaScript ships in the package.

**Data usage**, tick these:
- **Website content**: the prompt text the user chooses to squeeze.
- **Authentication information**: the user's own Claude API key (optional, stored locally, sent only to api.anthropic.com).

Then tick all three certifications:
- I do not sell or transfer user data to third parties, apart from the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:**
https://github.com/mturos19/Prompt4Dummies/blob/main/PRIVACY.md

## Distribution tab

Free. Visibility: Public. Regions: all.

## Rebuilding for a new version

1. Raise `"version"` in `manifest.json`.
2. Run `npm run e2e -- --shots store/raw`.
3. Run `python tools/store_assets.py`.
4. Upload the new zip under **Package**.
