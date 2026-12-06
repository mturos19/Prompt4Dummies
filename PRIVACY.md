# Privacy policy

Prompt4Dummies, a Chrome extension. Last updated: 6 December 2026.

## What the extension handles

- **The text you squeeze.** This is the prompt in a chat box, the text you select, or the text you paste into the popup.
- **Your Claude API key**, if you add one for AI rewrite.
- **Your settings, history and counter.** This covers your settings, the last 30 prompts you squeezed (if "Keep a history" is on), the total tokens saved, and the unsent text in the popup.

## Where it goes

- **Local squeezing (Light, Balanced, Max)** runs entirely in your browser. Nothing is sent anywhere.
- **AI rewrite** sends the text you squeeze, with your API key, to Anthropic's API at `api.anthropic.com`, and only when you choose AI. Testing a key calls the same API without sending any prompt text. Anthropic's handling of that data is covered by [Anthropic's privacy policy](https://www.anthropic.com/legal/privacy).
- Settings, history, the counter and the API key are stored with `chrome.storage.local`, in your browser profile only. They are not synced or uploaded.

The extension has no servers, no analytics, no ads and no tracking. The developer never receives your data. Your data is not sold, shared or used for anything except shortening your prompt.

## What it reads

The extension reads the message box on the supported chat sites (ChatGPT, Claude, Gemini, Perplexity, DeepSeek, Grok, Copilot and Le Chat) to show the token count and the Squeeze button. You can turn this off per site. On any other page it reads text only when you use the keyboard shortcut, the right-click menu or the popup.

## Deleting your data

Use **Clear history** and **Reset token counter** on the settings page, delete the API key there, or remove the extension. Removing it deletes everything it stored.

## Contact

Open an issue at https://github.com/mturos19/Prompt4Dummies/issues.
