// Rule-based prompt compressor. Pure functions with no browser APIs, so the
// same file runs in the service worker, the popup and the Node tests.
//
// Ground rule: never change meaning. Code, URLs, quoted strings, emails and
// file paths are shielded from every rule. Rules only remove wording that
// costs tokens but carries no instruction (greetings, politeness, filler,
// wordy stock phrases), and request wrappers are only stripped at the start
// of a sentence ("Can you explain X" -> "Explain X", but "What can you do?"
// is left alone).

export const LEVELS = ["light", "balanced", "aggressive"];

// Private-use characters: placeholders for shielded text, and a marker for
// "a sentence now starts here" so the next letter can be capitalised.
const PH_OPEN = "\uE000";
const PH_CLOSE = "\uE001";
const MARK = "\uE002";

const A = "['\u2019]"; // straight or curly apostrophe

// Order matters: fenced blocks before inline code.
const PROTECT_PATTERNS = [
  /```[\s\S]*?```/g, // fenced code
  /~~~[\s\S]*?~~~/g,
  /`[^`\n]+`/g, // inline code
  /\bhttps?:\/\/[^\s<>()"'`]*[^\s<>()"'`.,;:!?]/gi, // URLs
  /\bwww\.[^\s<>()"'`]*[^\s<>()"'`.,;:!?]/gi,
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, // emails
  /"[^"\n]{1,500}"/g, // "double quoted"
  /\u201C[^\u201D\n]{1,500}\u201D/g, // curly quoted
  /(?:\b[A-Za-z]:\\|~\/|\.{1,2}\/)[^\s"'`<>]+/g, // C:\x, ~/x, ./x, ../x
  /(?:[\w.-]+\/){2,}[\w.-]*/g, // a/b/c
  /\b[\w-]+(?:\/[\w.-]+)*\/[\w-]+\.[A-Za-z0-9]{1,8}\b/g, // dir/file.ext
];

function protect(text) {
  const store = [];
  let out = text;
  for (const re of PROTECT_PATTERNS) {
    out = out.replace(re, (m) => {
      store.push(m);
      return PH_OPEN + (store.length - 1) + PH_CLOSE;
    });
  }
  return { text: out, store };
}

function restore(text, store) {
  let out = text;
  // A placeholder can sit inside another shielded match, so unwrap repeatedly.
  for (let i = 0; i < 10 && out.includes(PH_OPEN); i++) {
    out = out.replace(/\uE000(\d+)\uE001/g, (_, n) => store[Number(n)]);
  }
  return out;
}

// Give the replacement the capitalisation of the original's first letter.
function matchCase(original, replacement) {
  const first = original.match(/\p{L}/u);
  if (first && first[0] !== first[0].toLowerCase()) {
    return replacement[0].toUpperCase() + replacement.slice(1);
  }
  return replacement;
}

const SENTENCE_START_BEFORE = new RegExp(`(?:^|\\n)[ \\t]*$|[.!?][ \\t]+$|${MARK}[ \\t]*$`);
const isSentenceStart = (before) => SENTENCE_START_BEFORE.test(before);

// Word-bounded, case-insensitive phrase list. Lookarounds instead of \b so
// phrases may begin or end with punctuation.
const w = (s) => new RegExp(`(?<![\\w'\u2019])(?:${s})(?![\\w'\u2019])`, "gi");

// Prefixes for wrappers that may only be removed at a sentence/clause start.
// Group 1 is kept; a MARK is added when it was a true sentence start.
const SENT = `(^|[.!?][ \\t]+|${MARK}[ \\t]*)`;
const CLAUSE = `(^|[.!?][ \\t]+|${MARK}[ \\t]*|,[ \\t]*|(?<![\\w'\u2019])(?:and|so|also|but|then|now|ok|okay)[ \\t]+)`;

const atStart = (prefix, body, flags = "gim") => [
  new RegExp(`${prefix}(?:${body})(?![\\w'\u2019])[ \\t]*`, flags),
  (m, pre) => pre + (isSentenceStart(pre) || pre === "" ? MARK : ""),
];

const GREET = "hi|hello|hey|hiya|heya|yo|greetings|good (?:morning|afternoon|evening|day)|dear";
const ADDRESSEE = `there|all|everyone|guys|team|folks|friend|buddy|mate|chatgpt|chat|gpt|claude|gemini|copilot|grok|ai|assistant|bot|sir|ma${A}?am`;

const GREETINGS = [
  // "Hi ChatGPT," / "hey there!" / "Hello" alone on a line / "hey can you..."
  [
    new RegExp(
      `^[ \\t]*(?:${GREET})(?![\\w'\u2019])(?:[ \\t]+(?:${ADDRESSEE})(?![\\w'\u2019]))?` +
        `(?:[ \\t]*[,!.:;\\-\u2013\u2014]+(?:[ \\t]*[:;]-?[)D])?|[ \\t]*$|[ \\t]+(?=(?:i|i${A}m|i${A}ve|can|could|would|so|please|pls|quick|need|help|what|how|why)(?![\\w'\u2019])))[ \\t]*`,
      "gim",
    ),
    () => MARK,
  ],
  atStart(SENT, `(?:i )?hope (?:you(?:${A}re| are)|this (?:message |email )?finds you) (?:doing |having )?(?:well|good|great|fine|ok|okay|a (?:good|great|nice|wonderful|lovely) (?:day|week))[^.!?\\n]{0,30}(?:[.!?]+|$)`),
  atStart(SENT, `how (?:are you|is it going|${A}s it going)(?: doing)?(?: today)?(?:[ \\t]*[?!.,]+|[ \\t]*$)`),
];

// Closers that only ever mean "thanks" (safe after plain whitespace).
const STRONG_THANKS =
  `(?:thanks|thank you|thank u)(?: (?:so|very) much)?(?: (?:a lot|a ton|again))? in advance` +
  `|(?:thanks|thank you|thank u) (?:so|very) much(?: (?:for (?:your|the|any|all the) (?:help|time|assistance|support|patience)))?` +
  `|thx|tysm|tia|much appreciated|(?:i )?(?:really )?appreciate (?:it|your help|the help|any help)` +
  `|any (?:help|advice|input) (?:is|would be) (?:greatly |much |really )?appreciated`;

// Closers that could also be content ("say thank you"), so they must stand alone.
const WEAK_THANKS =
  `(?:thanks|thank you|thank u|ty)(?: (?:a lot|a ton|again))?(?: for (?:your|the|any|all the) (?:help|time|assistance|support|patience))?` +
  `|cheers|(?:best |kind |warm )?regards|sincerely`;

const CLOSER_TAIL = `(?![\\w'\u2019])[ \\t]*[!.,]*[ \\t]*(?:[:;]-?[)D])?[ \\t]*$`;
const keepEndPunct = (m, pre) => pre.replace(/[ \t,\-\u2013\u2014]+$/, "");

const SIGNOFFS = [
  // A closing courtesy that ends a line.
  [new RegExp(`(^|[.!?)\\]][ \\t]*|${MARK}[ \\t]*|,[ \\t]*|[ \\t]+[-\u2013\u2014][ \\t]*|[ \\t]+)(?:${STRONG_THANKS})${CLOSER_TAIL}`, "gim"), keepEndPunct],
  [new RegExp(`(^|[.!?)\\]][ \\t]*|${MARK}[ \\t]*|,[ \\t]*|[ \\t]+[-\u2013\u2014][ \\t]*)(?:${WEAK_THANKS})${CLOSER_TAIL}`, "gim"), keepEndPunct],
  [w(`sorry (?:for|about) (?:the|this|my) (?:long|lengthy|wall of) (?:message|text|post|question)[.!]*`), ""],
  [w(`sorry if (?:this|that) (?:is|sounds) (?:like )?(?:a )?(?:dumb|stupid|silly|basic|noob) question[.!]*`), ""],
  [w(`(?:i )?hope (?:this|that|it) makes sense[.!]*`), ""],
];

// Throat-clearing at the start of a sentence: "So, ..." / "Ok so ..." / "Anyway, ...".
const OPENER_NEXT = `(?=[ \\t]*,|[ \\t]+\\S)`;
const OPENERS = [
  // "ok"/"alright" only with a comma or "so" after, so "OK button is broken" survives.
  atStart(SENT, `(?:(?:ok|okay|alright)(?=[ \\t]*,|[ \\t]+so[ \\t,])(?:[ \\t]*,)?[ \\t]*)?(?:so|anyways?)${OPENER_NEXT}(?:[ \\t]*,)?`),
  atStart(SENT, `(?:ok|okay|alright)[ \\t]*,`),
];

// Request wrappers -> imperative, only at a sentence/clause start.
const POLITENESS = [
  atStart(CLAUSE, `i was (?:wondering|hoping) (?:if|whether) you (?:could|would|can)|i was hoping you could`),
  atStart(CLAUSE, `(?:would|is) it (?:be )?possible for you to|do you think you could|would you be (?:so )?kind (?:enough )?(?:as )?to|would you be able to|(?:could|can) you possibly`),
  atStart(CLAUSE, `(?:could|can|would|will) you(?: (?:please|pls|plz|kindly))?(?=[ \\t]+\\w)`),
  atStart(CLAUSE, `i(?: would|${A}d) (?:really )?(?:like|love) (?:for )?you to|i (?:really )?(?:want|need) you to|i(?: would|${A}d) appreciate (?:it )?if you (?:could|would)`),
  [new RegExp(`(?<!\\bto[ \\t])(?<![\\w'\u2019])(?:please|pls|plz|ple+a+se|kindly)(?![\\w'\u2019])`, "gi"), ""],
  [w(`if (?:you )?(?:don${A}t|do not) mind|if (?:it${A}s|it is) not too much (?:trouble|to ask)|when you (?:get a chance|have (?:a moment|a sec|time))`), ""],
];

const FILLERS = [
  // Preambles that announce a question instead of asking it.
  atStart(
    SENT,
    `i have a (?:quick |small |simple |short )?question(?:[ \\t]+(?:for you|about this))?[ \\t]*[:.!]` +
      `|my question is[ \\t]*(?::|(?=[ \\t]+(?:how|what|why|when|where|which|who|whether|if|can|could|should|would|is|are|do|does|did)(?![\\w'’])))` +
      `|the question is[ \\t]*:` +
      `|here(?:${A}s| is) my question[ \\t]*[:.]?` +
      `|i need (?:some |a little )?help(?: with (?:something|this))?[ \\t]*[:.!]` +
      `|can i ask (?:you )?(?:something|a question)[ \\t]*\\?`,
  ),
  [w("um+|uh+|erm|hmm+"), ""],
  [w("lol|lmao|lmfao|rofl|haha+|hehe+|xd"), ""],
  [w("tbh|ngl|imo|imho|fwiw|btw|bruh"), ""],
  [w("basically|literally|honestly"), ""],
  [w("like i said|as i said|as i mentioned"), ""],
  [w("(?:if )?you know what i mean|iykwim"), ""],
  [/,[ \t]*you know(?=[ \t]*(?:,|[.!?]|$))/gim, ""],
  [w("and stuff(?: like that)?|and things like that|or something(?: like that)?|and whatnot"), ""],
  [w(`it is important to note that|it${A}s important to note that|it should be noted that|it is worth noting that|it${A}s worth noting that`), ""],
  [w(`i just want(?:ed)? to|i${A}m just trying to|i am just trying to`), "I want to"],
  [w("just wondering|quick question|random question|dumb question|stupid question|silly question"), ""],
];

// Wordy phrase -> shorter phrase with the same meaning.
const WORDY = [
  [w("in order to|so as to"), "to"],
  [w("due to the fact that|owing to the fact that|in light of the fact that|given the fact that|because of the fact that|on account of the fact that"), "because"],
  [w("despite the fact that|in spite of the fact that"), "although"],
  [w("at this point in time|at the present time|at this moment in time|as of right now"), "now"],
  [w("in the event that|in the case that"), "if"],
  [w("for the purpose of"), "for"],
  [w("with regards? to|in regards? to|in reference to|pertaining to"), "about"],
  [w("a large number of|a great number of|a huge number of"), "many"],
  [w("a small number of"), "a few"],
  [w("is able to|are able to"), "can"],
  [w("has the ability to|have the ability to"), "can"],
  [w("is unable to|are unable to"), "cannot"],
  [w("make sure that"), "ensure"],
  [w("as soon as possible"), "ASAP"],
  [w("whether or not"), "whether"],
  [w("each and every"), "every"],
  [w("first and foremost"), "first"],
  [w("on a daily basis"), "daily"],
  [w("on a weekly basis"), "weekly"],
  [w("on a monthly basis"), "monthly"],
  [w("on a regular basis"), "regularly"],
  [w("at all times"), "always"],
  [w("prior to"), "before"],
  [w("subsequent to"), "after"],
  [w("in close proximity to"), "near"],
  [w("a sufficient (?:amount|number) of|an adequate (?:amount|number) of"), "enough"],
  [w("in a timely manner"), "promptly"],
  [w("until such time as"), "until"],
  [w("and so on and so forth|and so forth|and so on"), "etc."],
  [w("help me to"), "help me"],
  [w("give me an explanation (?:of|for)|provide (?:me with )?an explanation (?:of|for)"), "explain"],
  [w("provide (?:me with )?a (?:short |brief )?summary of|give me a (?:short |brief )?summary of"), "summarize"],
  [w("tell me about"), "describe"],
  [w("very very|really really|super super"), "very"],
];

// Text-speak that tokenizes worse than the plain word.
const TEXTSPEAK = [
  [/(?<!\w)w\/o(?!\w)/gi, "without"],
  [/(?<!\w)w\/(?=[ \t])/gi, "with"],
  [/(?<![\w/])(?:bc|b\/c)(?![\w/])/g, "because"], // lowercase only: "BC" is a date/place
  [w("cuz|coz"), "because"],
  [/\b(can|could|would|will|do|did|are|thank|should|help|tell|give|show|ask|love|want)([ \t]+)u(?![\w'.])/gi, (m, a, s) => `${a}${s}you`],
  [/(?<![\w'])u(?=[ \t]+(?:can|are|know|think|want|need|could|should|would|will|mean)\b)/gi, (m) => matchCase(m, "you")],
];

// Aggressive only: telegraphic style. Models read it fine; it is terser for humans.
const TELEGRAPHIC = [
  // Only lowercase a/an ("Plan A" survives); never before a conjunction or verb ("option a or b").
  [/(?<![\w'\u2019])(?:[Tt]he|a|an)[ \t]+(?=[A-Za-z0-9\uE000])(?!(?:or|and|nor|but|to|of|is|are|was|were|be|then|if|vs)(?![\w'\u2019]))/g, ""],
  [w("really|very|quite|extremely|incredibly|pretty much|actually|simply|just"), ""],
  [w(`i think(?: that)?|i believe(?: that)?|i feel like|i guess|it seems (?:like|that)`), ""],
  [w(`i want to know|i(?: would|${A}d) like to know`), ""],
  [w("in my opinion"), ""],
  // Markdown emphasis costs tokens and rarely changes the instruction.
  [/\*\*(?=\S)([^*\n]+?)\*\*/g, (m, s) => s],
  [/(?<!\w)__(?=\S)([^_\n]+?)__(?!\w)/g, (m, s) => s],
];

// Drop exact repeats of a sentence ("Keep it short. ... Keep it short.").
function dedupeSentences(text) {
  const seen = new Set();
  return text.replace(/[^.!?\n]+[.!?]*/g, (s) => {
    const key = s.toLowerCase().replace(/[\s.!?]+/g, " ").trim();
    if (key.length < 20 || key.includes(PH_OPEN)) return s;
    if (seen.has(key)) return "";
    seen.add(key);
    return s;
  });
}

// Pictographic emoji (not (c), (R), TM) plus a small set of unambiguous emoticons.
const EMOJI_RE = /(?![\u00A9\u00AE\u2122])(?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D(?:\p{Extended_Pictographic}|\uFE0F)?|[\u{1F3FB}-\u{1F3FF}])*/gu;
const EMOTICON_RE = /(^|[ \t])(?::-?\)|:-?\(|:-?D|;-?\)|:-?[Pp]|:\/|xD|XD|\^_\^|-_-)(?=[ \t]|$|[.,!?])/gm;

function applyRules(text, rules) {
  let out = text;
  for (const [re, rep] of rules) {
    if (typeof rep === "function") {
      out = out.replace(re, rep);
    } else if (rep === "") {
      out = out.replace(re, (...args) => {
        const offset = args[args.length - 2];
        const whole = args[args.length - 1];
        return isSentenceStart(whole.slice(0, offset)) ? MARK : "";
      });
    } else {
      out = out.replace(re, (m) => matchCase(m, rep));
    }
  }
  return out;
}

// Capitalise where a deletion left a new sentence start, then drop markers.
function resolveMarks(text) {
  let t = text.replace(new RegExp(`${MARK}[ \\t,;:.!?${MARK}]*`, "g"), MARK);
  t = t.replace(new RegExp(`${MARK}(\\p{Ll})`, "gu"), (m, c) => c.toUpperCase());
  return t.split(MARK).join("");
}

// Fix spacing and punctuation left behind by deletions.
function tidy(text) {
  let t = text;
  t = t.replace(/[ \t]+$/gm, "");
  t = t.replace(/([^\s])[ \t]{2,}/g, "$1 "); // inner runs of spaces; indentation kept
  t = t.replace(/[ \t]+([,.;:!?)\]])/g, "$1");
  t = t.replace(/([(\[])[ \t]+/g, "$1");
  t = t.replace(/,(?:[ \t]*,)+/g, ",");
  t = t.replace(/([.!?;:])[ \t]*,/g, "$1");
  t = t.replace(/,[ \t]*([.!?;:])/g, "$1");
  t = t.replace(/,[ \t]*$/gm, ""); // dangling comma at line end
  t = t.replace(/^([ \t]*)[,;][ \t]*/gm, "$1");
  t = t.replace(/!{2,}/g, "!");
  t = t.replace(/\?{2,}/g, "?");
  t = t.replace(/(?:\?!|!\?)[?!]*/g, "?");
  t = t.replace(/\.{4,}/g, "...");
  t = t.replace(/^[ \t]*[.!?,;:]+[ \t]*$/gm, "");
  t = t.replace(/\n{3,}/g, "\n\n");
  return t.trim();
}

/**
 * Compress a prompt.
 * @param {string} input
 * @param {{level?: "light"|"balanced"|"aggressive", stripEmoji?: boolean}} [opts]
 * @returns {string}
 */
export function compress(input, opts = {}) {
  if (typeof input !== "string" || !input.trim()) return "";
  const level = LEVELS.includes(opts.level) ? opts.level : "balanced";
  const stripEmoji = opts.stripEmoji !== false;

  // Strip characters we use internally so user text can never collide with them.
  // Normalise invisible characters (non-breaking and zero-width spaces cost tokens).
  const clean = input
    .replace(/\r\n?/g, "\n")
    .replace(/[\uE000-\uE002]/g, "")
    .replace(/[\u00A0\u202F]/g, " ")
    .replace(/[\u200B\u2060\uFEFF]/g, "");
  const { text: shielded, store } = protect(clean);
  let t = shielded;

  if (stripEmoji) {
    t = t.replace(EMOJI_RE, "");
    t = t.replace(EMOTICON_RE, "$1");
  }

  const full = level !== "light";
  t = applyRules(t, GREETINGS);
  if (full) t = applyRules(t, TEXTSPEAK); // first, so "can u" reads as "can you"
  if (full) t = applyRules(t, FILLERS);
  t = applyRules(t, OPENERS);
  t = applyRules(t, SIGNOFFS);
  t = applyRules(t, POLITENESS);
  if (full) t = applyRules(t, WORDY);
  if (level === "aggressive") t = applyRules(t, TELEGRAPHIC);

  t = resolveMarks(t);
  t = tidy(t);
  if (full) t = tidy(dedupeSentences(t));
  t = restore(t, store);

  // Never hand back nothing for a non-empty prompt (e.g. input was just "thanks!").
  return t.trim() || clean.trim();
}

/**
 * Rough token estimate (no tokenizer ships in the browser). Tracks BPE
 * tokenizers within roughly 10-20% on English prose: common words are one
 * token, long words split, digits group in threes, symbols cost one each.
 * @param {string} text
 * @returns {number}
 */
export function estimateTokens(text) {
  if (!text) return 0;
  let n = 0;
  const parts = text.match(/\p{L}+|\p{N}+|[^\s\p{L}\p{N}]/gu) || [];
  for (const p of parts) {
    if (/^\p{L}/u.test(p)) n += p.length <= 7 ? 1 : Math.ceil(p.length / 5);
    else if (/^\p{N}/u.test(p)) n += Math.ceil(p.length / 3);
    else n += p.codePointAt(0) > 0xffff ? 2 : 1;
  }
  n += (text.match(/\n+/g) || []).length;
  return n;
}

export function savings(before, after) {
  const a = estimateTokens(before);
  const b = estimateTokens(after);
  return { before: a, after: b, saved: a - b, pct: a ? Math.round(((a - b) / a) * 100) : 0 };
}
