// AI chat sites where the in-page Squeeze button appears automatically.
// Keep in sync with manifest.json "content_scripts" matches (a unit test checks).
export const SITES = [
  { host: "chatgpt.com", name: "ChatGPT", match: "https://chatgpt.com/*" },
  { host: "chat.openai.com", name: "ChatGPT (legacy)", match: "https://chat.openai.com/*" },
  { host: "claude.ai", name: "Claude", match: "https://claude.ai/*" },
  { host: "gemini.google.com", name: "Gemini", match: "https://gemini.google.com/*" },
  { host: "perplexity.ai", name: "Perplexity", match: "https://*.perplexity.ai/*" },
  { host: "chat.deepseek.com", name: "DeepSeek", match: "https://chat.deepseek.com/*" },
  { host: "grok.com", name: "Grok", match: "https://grok.com/*" },
  { host: "copilot.microsoft.com", name: "Copilot", match: "https://copilot.microsoft.com/*" },
  { host: "chat.mistral.ai", name: "Le Chat (Mistral)", match: "https://chat.mistral.ai/*" },
];

/** The supported site a hostname belongs to (exact host or a subdomain of it), or null. */
export function siteFor(hostname) {
  if (!hostname) return null;
  const h = hostname.toLowerCase();
  return SITES.find((s) => h === s.host || h.endsWith(`.${s.host}`)) || null;
}
