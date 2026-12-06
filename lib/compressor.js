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
// "An indirect question was unwrapped here": repairQuestions fixes its word order.
const QMARK = "\uE003";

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

// Like atStart at a clause start, but "X and could you Y" becomes "X. Y":
// a joining and/so/but turns into a sentence break (same token cost).
// q = QMARK flags what follows as an indirect question ("how it works").
const atClause = (body, q = "") => [
  new RegExp(`${CLAUSE}(?:${body})(?![\\w'\u2019])[ \\t]*`, "gim"),
  (m, pre, offset, whole) => {
    if (/^(?:and|so|but)[ \t]+$/i.test(pre)) {
      return (isSentenceStart(whole.slice(0, offset)) ? "" : ". ") + q + MARK;
    }
    return pre + q + (isSentenceStart(pre) || pre === "" ? MARK : "");
  },
];

const WH = `(?:how|what|why|where|when|which|who)(?![\\w'\u2019])`;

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
  `(?:thanks|thank you|thank u)(?: (?:so |very )+much)?(?: (?:a lot|a ton|again))? in advance` +
  `|(?:thanks|thank you|thank u) (?:so |very )+much(?: (?:for (?:your|the|any|all the) (?:help|time|assistance|support|patience)))?` +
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
  [w(`(?:i )?hope (?:this|that|it) makes sense[.!]*`), ""],
];

// Apologies and self-deprecation. Runs before FILLERS, which would otherwise
// eat "dumb question" out of the middle of "sorry if this is a dumb question".
const DUMB = `(?:a |such a )?(?:really |very |super )?(?:dumb|stupid|silly|basic|noob|obvious|newbie|beginner) question`;
const APOLOGIES = [
  atClause(
    `(?:i${A}m |i am )?(?:really |so |very )?sorry` +
      `(?: (?:to (?:bother|trouble|disturb|ask) you|for (?:bothering|troubling|disturbing|asking) you` +
      `|(?:for|about) (?:the|this|my) (?:long|lengthy|wall of) (?:message|text|post|question)` +
      `|if (?:this|that|it) (?:is|sounds|seems) (?:like )?${DUMB}|(?:for|about) (?:the |this |a |my )?${DUMB}` +
      `|(?:in advance|if i${A}m (?:being )?(?:annoying|a pain))))` +
      `(?:[ \\t]*,?[ \\t]*but|[ \\t]*[.!,]+)?`,
  ),
  atClause(`(?:this |it )?(?:might|may|could) (?:be|sound like) ${DUMB}(?:[ \\t]*,?[ \\t]*but|[ \\t]*[.!,]+)?`),
  atClause(`(?:i know |i${A}m sure )?(?:this|it)(?:${A}s| is) (?:probably )?${DUMB}(?:[ \\t]*,?[ \\t]*but|[ \\t]*[.!,]+)?`),
];

// Throat-clearing at the start of a sentence: "So, ..." / "Ok so ..." / "Anyway, ...".
const OPENER_NEXT = `(?=[ \\t]*,|[ \\t]+\\S)`;
const OPENERS = [
  // "ok"/"alright" only with a comma or "so" after, so "OK button is broken" survives.
  atStart(SENT, `(?:(?:ok|okay|alright)(?=[ \\t]*,|[ \\t]+so[ \\t,])(?:[ \\t]*,)?[ \\t]*)?(?:so|anyways?)${OPENER_NEXT}(?:[ \\t]*,)?`),
  atStart(SENT, `(?:ok|okay|alright)[ \\t]*,`),
];

// Request wrappers -> imperative, only at a sentence/clause start.
const SOFT = `(?:[ \\t]+(?:please|pls|plz|kindly|maybe|possibly|perhaps|just))*`;
const YOU_COULD = `you (?:could|would|can|might|will)${SOFT}`;
const NICE = `(?:really |very |so |super |truly )?(?:great|awesome|amazing|helpful|perfect|nice|appreciated|much appreciated|wonderful|fantastic|lovely|ideal|good|cool|brilliant|fab|ace|sweet)`;
const POLITENESS = [
  // "If you could give an example, that would be great." -> "Give an example."
  [
    new RegExp(`(^|[.!?][ \\t]+|${MARK}[ \\t]*|,[ \\t]*|(?<![\\w'’])(?:and|so|also|but)[ \\t]+)if ${YOU_COULD}[ \\t]+([^.!?\\n]+?)[ \\t]*,?[ \\t]+(?:that|it|this) would be ${NICE}(?![\\w'’])`, "gim"),
    (m, pre, body) => pre + (isSentenceStart(pre) || pre === "" ? MARK : "") + body,
  ],
  atClause(`(?:i(?:${A}m| am| was) )?(?:just )?(?:wondering|hoping) (?:if|whether) ${YOU_COULD}|i (?:was |am |${A}m )?hoping ${YOU_COULD}|i wonder (?:if|whether) ${YOU_COULD}`),
  atClause(`i(?:${A}m| am) writing to (?:ask|request|inquire|see) (?:if|whether) ${YOU_COULD}`),
  atClause(`(?:would|is) it (?:be )?possible for you to|do you think ${YOU_COULD}|would you be (?:so )?kind (?:enough )?(?:as )?to|would you be able to${SOFT}`),
  atClause(`is there (?:any|a|some) (?:way|chance) (?:that )?${YOU_COULD}|it would be ${NICE} if ${YOU_COULD}`),
  // Not before verbs that make it a real question about "you" ("Can you swim?", "Would you rather...").
  atClause(`(?:could|can|would|will) you${SOFT}(?=[ \\t]+\\w)(?![ \\t]+(?:be|rather|like|prefer|mind|remember|recall|see|hear|feel|smell|taste|believe|access|browse|swim|drive|fly|dream|still|really|ever|actually|even|not|ever|have|get|go|come|live|survive|imagine|tell if|tell whether)(?![\\w'’]))`),
  atClause(`i(?: would|${A}d) (?:really |so )?(?:like|love) (?:for )?you to|i (?:really |just )?(?:want|need) you to|i(?: would|${A}d) (?:really |truly |greatly |so )?(?:appreciate|love) (?:it )?if ${YOU_COULD}`),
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
  // "so like why does..." / "Like, I tried..." (not "Like what you did before, ...").
  atStart(SENT, `(?:so[ \\t,]+like(?:[ \\t]*,)?|like[ \\t]*,)(?=[ \\t]+(?:${WH}[ \\t]+\\S|i(?:${A}m|${A}ve)?(?![\\w'’])))`),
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
  [w("by the way|at the end of the day|to be honest|to be fair|for what it${A}s worth|needless to say"), ""],
  [/(?<![\w'’])(i)[ \t]+just(?=[ \t]+(?:need|want|wanted|have|had)(?![\w'’]))/gi, (m, i) => i],
  // "... and I need some help." / "I need help with something." with nothing after it.
  [new RegExp(`[ \\t]*,?[ \\t]+and[ \\t]+i (?:really )?need (?:some |a little |a bit of )?help(?: with (?:something|this|a few things))?(?=[ \\t]*[.!:])`, "gi"), ""],
];

// Questions dressed up as statements or wrapped in "do you know".
// Balanced and up; runs after POLITENESS so "Can you tell me how" -> "Tell me how" -> "How".
const ASKS = [
  atClause(`do you (?:happen to )?know(?=[ \\t]+${WH})`, QMARK),
  atClause(`do you have (?:any|an) (?:idea|clue|thoughts|suggestions?)(?:[ \\t]+(?:on|about|as to))?(?=[ \\t]+${WH})`, QMARK),
  atClause(
    `(?:i${A}m|i am|i was|i${A}ve been|i have been) (?:(?:really |still )?trying to (?:figure out|understand|work out|learn|find out)|(?:really )?(?:wondering|curious(?: about)?))` +
      `(?: for (?:a (?:really |very )?(?:long time|while)|ages|hours|days|weeks))?(?=[ \\t]+${WH})`,
    QMARK,
  ),
  atClause(`i (?:want|need|would like|${A}d like|wanted) to (?:know|understand|learn|find out|ask(?: you)?)(?:[ \\t]+about)?(?=[ \\t]+${WH})`, QMARK),
  // "I've tried a bunch of things but nothing seems to work." says nothing the question doesn't.
  [new RegExp(`(^|[.!?][ \\t]+|${MARK}[ \\t]*)i(?:${A}ve| have) tried (?:many|lots of|a lot of|a bunch of|several|various|different|everything|all sorts of)(?: (?:things|ways|approaches|options|solutions|fixes))?(?:,? (?:but|and) nothing (?:seems to |seemed to )?(?:work(?:s|ed)?|help(?:s|ed)?))?[ \\t]*(?:[.!]+[ \\t]*|$)`, "gim"), (m, pre) => pre + MARK],
  // "Tell me what the capital of France is." -> "What is the capital of France?"
  [
    new RegExp(`${CLAUSE}(?:can you |could you )?(?:tell|let) me(?: know)? (what|who|where|which) ((?:the|a|an|my|this|that|these|those)[ \\t][^.?!\\n,]{1,60}?) (is|are|was|were)[ \\t]*[.?!]?(?=[ \\t]*$|[ \\t]+\\S)`, "gim"),
    (m, pre, wh, subj, verb) => {
      if (/(?<![\w'’])(?:i|you|we|they|he|she|it|is|are|was|were)(?![\w'’])/i.test(subj)) return m;
      const lead = /^(?:and|so|but)[ \t]+$/i.test(pre) ? ". " : pre;
      return lead + MARK + `${wh} ${verb.toLowerCase()} ${subj}?`;
    },
  ],
  atClause(`(?:take|have) a (?:quick )?look at (?:it|this|my code|the code|this code|that)(?:[ \\t]+and)?(?=[ \\t]+\\w)`),
  atClause(`(?:tell|let) me(?: know)?(?=[ \\t]+${WH}[ \\t]+(?:is|are|was|were|do|does|did|can|could|should|would|will|has|have|causes?|happens?|makes?|went|goes)(?![\\w'’]))`),
  // "Help me out with something." / "I need some help." with nothing else in the sentence.
  atStart(SENT, `(?:help me(?: out)?(?: with (?:something|this|a few things|a problem))?|i (?:really )?need (?:some |a little |a bit of )?help(?: with (?:something|this|a few things))?)[ \\t]*[.!:]`),
  // "Basically what I want to do is I want to create" -> "I want to create".
  [new RegExp(`${SENT}what i (want|need)(?: to do)? is(?:[ \\t]+i (?:want|need)(?=[ \\t]+to)|[ \\t]+(?=to[ \\t]))`, "gim"), (m, pre, v) => pre + MARK + "I " + v.toLowerCase()],
  // "Here's the paragraph:" -> "Paragraph:"; "... this article. Here it is:" -> "... this article:"
  [new RegExp(`${SENT}here(?:${A}s| is| are) (?:the|my|our|an?|your) ([\\p{L}-]+)[ \\t]*:`, "gimu"), (m, pre, noun) => pre + MARK + noun + ":"],
  [new RegExp(`[ \\t]*[.!?]?[ \\t]+here(?: it is| they are| you go|${A}s the text|${A}s what i have)[ \\t]*:`, "gi"), ":"],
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
  [w("(explain|describe|show) to me"), (m, v) => v],
  // "Write me a poem" -> "Write a poem" (before Max drops the article that marks it safe).
  [new RegExp(`${SENT}(write|make|give|create|find|draft|build|generate|get|send|compose|prepare|design|plan|suggest|recommend|list|provide)[ \\t]+me[ \\t]+(?=(?:a|an|some|the|one|two|three|four|five|few|several|\\d|)(?![\\w'’]))`, "gim"), (m, pre, v) => pre + v + " "],
  [/[ \t]*,?[ \t]+and[ \t]+i (?:don[''’]?t|do not|have no idea|can[''’]?t (?:figure out|tell))(?: know)? why(?=[ \t]*[.!?])/gi, ""],
  [w("all of (the|my|your|our|their|these|those)"), (m, d) => matchCase(m, `all ${d}`)],
  [w("(?:a (?:whole )?(?:bunch|ton|load)|tons|loads) of(?= [\\w-]+s(?![\\w'’]))"), "many"],
  [w("a little bit"), "a bit"],
  [w("the following(?=[ \\t]*:| [A-Za-z-]+(?![\\w'’]))"), (m, offset, whole) => {
    const next = (whole.slice(offset + m.length).match(/^[ \t]*([A-Za-z-]*)/) || [])[1] || "";
    return matchCase(m, /[^s]s$/i.test(next) ? "these" : "this");
  }],
  [w("making sure(?: that)?"), "ensuring"],
  [w("make sure(?: that)?(?= (?:you|it|the|this|they|all|each|every|there)(?![\\w'’]))"), "ensure"],
  [/(?<=\b\d+[ \t]+(?:words?|lines?|pages?|sentences?|paragraphs?|characters?|minutes?|seconds?))[ \t]+(?:long|in length)(?![\w'’])/gi, ""],
  [w("in (?:a )?(?:simple|easy|plain) (?:terms|words|way|language|english)"), "simply"],
  [w("(?:that|which) (?:is|are) (?:able|going) to"), (m) => matchCase(m, /able/i.test(m) ? "that can" : "that will")],
  [w("a (?:lot|ton) better"), "much better"],
  [w("each and every one of"), "all"],
  [w("the reason (?:why )?is because"), "because"],
  [w("in the near future"), "soon"],
  [w("a majority of|the majority of"), "most"],
  [w("in addition to"), "besides"],
  [w("with the exception of"), "except"],
  [w("as well as"), "and"],
  // "It should be short and it should rhyme" -> "It should be short and rhyme".
  // Not after "not"/"shouldn't": "must not crash and log errors" would negate both.
  [/(?<![\w'’])(it|they|this|you)[ \t]+(should|must|needs? to|has to|have to)(?![\w'’]|[ \t]+(?:not|never)(?![\w'’]))([^.!?\n]+?)[ \t]+and[ \t]+\1[ \t]+\2(?=[ \t])/gi, (m, s, v, mid) => `${s} ${v}${mid} and`],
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

// Aggressive only: intensifiers, hedges and soft asides. Grammar stays intact:
// dropping articles saved ~3% and made every prompt read like a telegram.
const TELEGRAPHIC = [
  [w("really|very|quite|extremely|incredibly|pretty much|actually|simply|just"), ""],
  [w(`i think(?: that)?|i believe(?: that)?|i feel like|i guess|it seems (?:like|that)`), ""],
  [w(`i want to know|i(?: would|${A}d) like to know`), ""],
  [w("in my opinion"), ""],
  [w(`if (?:that${A}s|that is|it${A}s|it is) possible|if possible|or (?:anything|something) like that`), ""],
  [w("some(?= [a-z])(?! (?:of|more|other|kind|sort|time|times|point|day|people|one|thing|things|how|where)(?![\\w'’]))"), ""],
  [/(?<=(?<![\w'’])(?:so|sure|ensure|know|think|believe|say|says|said|mean|means|realize|notice|note))[ \t]+that(?=[ \t]+(?:i|you|it|he|she|we|they|the|this|my|your|our|their|there|a|an)(?![\w'’]))/gi, ""],
  [w(`what(?:${A}s| is) (?:the )?best way to`), "best way to"],
  [w("how (?:do|can|should) i(?= [a-z])"), "how to"],
  atStart(SENT, "also"),
  // Trailing "What do you think?" after another sentence.
  [new RegExp(`([.!?:])[ \\t]+(?:what do you think|any (?:ideas|thoughts|suggestions|tips)|thoughts)\\?[ \\t]*$`, "gim"), (m, p) => p],
  [w("kinda|sorta"), ""],
  [w("a (?:tiny |little )?(?:bit|little)(?= (?:more|less|shorter|longer|better|simpler|easier|harder|faster|slower|clearer|smaller|bigger)(?![\\w'’]))"), ""],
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

// Sentence-level tightening of requests that now start with a verb.
const words = (s) => new Set(s.split(" "));
// "Write it for me" -> "Write it".
const FOR_ME_VERBS = words("write summarize summarise translate rewrite fix draft explain make create generate check proofread edit review debug solve code convert format outline compose calculate plan design build prepare simplify shorten correct improve rephrase paraphrase");
// "Write me a poem" -> "Write a poem" (only before a determiner or number).
const DROP_ME_VERBS = words("write make give create find draft build generate get send compose prepare design plan suggest recommend list provide");
// A "?" on these becomes "." ("Explain X?" is a request, not a question).
const ASK_VERBS = words("explain write summarize summarise translate rewrite give tell help create generate describe make show find suggest recommend draft compose fix debug solve calculate compare define proofread rephrase paraphrase simplify");
// "Help me <verb>" -> "<Verb>" unless the next word is not a verb.
const HELP_STOP = words("with out on in for at by and or please pls now asap here there if so because a an the my your our this that these those it them him her me i you to get");

function tightenRequests(text) {
  return text.replace(/[^.!?\n]+[.!?]*/g, (sentence) => {
    const lead = sentence.match(/^\s*/)[0];
    let s = sentence.slice(lead.length);
    let verb = (s.match(/^\p{L}+/u) || [""])[0].toLowerCase();
    if (!verb) return sentence;
    const wasCap = /^\p{Lu}/u.test(s);
    if (verb === "help") {
      const h = s.match(/^help[ \t]+me(?:[ \t]+out)?(?:[ \t]+to)?[ \t]+(\p{L}+)/iu);
      if (h && !HELP_STOP.has(h[1].toLowerCase()) && /^\p{Ll}+$/u.test(h[1])) {
        const next = h[1] === "understand" ? "explain" : h[1];
        s = (wasCap ? next.charAt(0).toUpperCase() + next.slice(1) : next) + s.slice(h[0].length);
        verb = next;
      }
    }
    if (DROP_ME_VERBS.has(verb)) {
      s = s.replace(/^(\p{L}+)[ \t]+me[ \t]+(?=(?:a|an|some|the|one|two|three|four|five|few|several|\d|)(?![\w'’]))/u, "$1 ");
    }
    if (FOR_ME_VERBS.has(verb)) s = s.replace(/[ \t]+for me(?=[ \t]*[.!?]*$)/i, "");
    if (ASK_VERBS.has(verb) && /\s/.test(s.trim())) s = s.replace(/\?$/, ".");
    return lead + s;
  });
}

// Word-order repair for indirect questions left behind when a wrapper is cut:
// "Do you know why it crashes?" -> QMARK"Why it crashes?" -> "Why does it crash?".
const Q_AUX = "am|is|are|was|were|do|does|did|can|could|should|would|will|might|may|must|has|have|had|shall";
const Q_AUX_RE = new RegExp(`^(?:to|${Q_AUX}|causes?|happens?|makes?|goes|went)(?![\\w'’])`, "i");
const Q_NOT = `(?:is|are|was|were|do|does|did|could|should|would|has|have|had)n['’]t|can['’]t|won['’]t`;
const Q_INVERT_RE = new RegExp(`^(i|you|we|they|he|she|it|this|that)[ \\t]+(${Q_AUX}|${Q_NOT})(?![\\w'’])(.*)$`, "i");
const Q_ADVERB = words("always never still just only also often sometimes really actually even ever suddenly");
// Irregular past tenses: "how they built it" must not become "How do they built it".
const Q_PAST = words("built made got went came took wrote ran saw found gave knew thought said told left put set sent broke chose spent lost kept brought bought caught taught held felt meant paid sold won began drew grew threw flew forgot hid led read became did had");

function repairQuestions(text) {
  // "3.12" and "node.js" do not end the sentence.
  return text.replace(/(?:[^.!?\n]|\.(?=\w))+[.!?]*/g, (sentence) => {
    if (!sentence.includes(QMARK)) return sentence;
    const lead = sentence.match(/^\s*/)[0];
    const s = sentence.slice(lead.length);
    if (!s.startsWith(QMARK)) return sentence.split(QMARK).join("");
    const body = s.split(QMARK).join("").replace(/[ \t]*[.!?]*$/, "");
    const m = body.match(/^(how|what|why|where|when|which|who)[ \t]+(.+)$/iu);
    if (!m) return lead + s.split(QMARK).join("");
    const wh = m[1][0].toUpperCase() + m[1].slice(1).toLowerCase();
    // "it's slow" -> "it is slow", "it's been" -> "it has been", "they're" -> "they are", "I'm" -> "I am".
    const rest = m[2].replace(/^(i|you|we|they|he|she|it|this|that)['’](m|re|s)(?![\w'’])/i, (x, p, c) =>
      `${p} ${/^m$/i.test(c) ? "am" : /^re$/i.test(c) ? "are" : /^[ \t]+(?:been|got)(?![\w'’])/.test(m[2].slice(x.length)) ? "has" : "is"}`);
    const pron = (p) => (p.toLowerCase() === "i" ? "I" : p.toLowerCase());
    const explain = `${lead}Explain ${wh.toLowerCase()} ${rest}.`;
    if (Q_AUX_RE.test(rest)) return `${lead}${wh} ${rest}?`; // already a question: "How to X", "What is X"
    const inv = rest.match(Q_INVERT_RE);
    const a = inv && inv[2].toLowerCase();
    // "what it did to the file", "why I have to restart": main verb, left to the rules below.
    const mainVerb = inv && inv[3].trim() &&
      (/^d(?:o|oes|id)$/.test(a) ? !/^[ \t]+(?:not|never)(?![\w'’])/.test(inv[3]) : /^ha(?:s|ve|d)$/.test(a) && /^[ \t]+to(?![\w'’])/.test(inv[3]));
    if (inv && !mainVerb) {
      const [, subj, , tail] = inv;
      if (tail.trim()) return `${lead}${wh} ${a} ${pron(subj)}${tail}?`; // "what I might be doing wrong"
      if (/^d(?:o|oes|id)$/.test(a)) return `${lead}${wh} ${a} ${pron(subj)} do?`; // "what it does"
      if (/^ha(?:s|ve|d)$/.test(a)) return explain; // "what it has"
      return `${lead}${wh} ${a} ${pron(subj)}?`; // "what it is" -> "What is it"
    }
    // "where the config file is" -> "Where is the config file"
    const np = rest.match(/^((?:the|a|an|my|your|our|their|this|that|these|those)[ \t][^,;:]{1,60}?)[ \t]+(is|are|was|were)$/i);
    if (np) return `${lead}${wh} ${np[2].toLowerCase()} ${np[1]}?`;
    // Already in question order: "who wrote this", "what happened", "which library is best", "how many X are in Y".
    const subjQ = /^(?:who|what|which)$/i.test(wh) || (wh === "How" && /^(?:many|much)[ \t]/i.test(rest));
    const r = wh === "How" ? rest.replace(/^(?:many|much)[ \t]+/i, "") : rest;
    const first = (r.match(/^\p{Ll}+/u) || [""])[0];
    if (subjQ && (Q_PAST.has(first) || /..ed$/.test(first) || /^\p{Ll}+[ \t]+(?:is|are|was|were)[ \t]+\S/u.test(r))) return `${lead}${wh} ${rest}?`;
    // "why it crashes" -> "Why does it crash"; "how I fix this" -> "How do I fix this".
    const pv = rest.match(/^([Ii]|you|we|they|he|she|it)[ \t]+(\p{Ll}+)(?![\w'’])(.*)$/u);
    if (pv && pv[2] === "did") return `${lead}${wh} did ${pron(pv[1])} do${pv[3]}?`; // "how they did it"
    // "-eed" is not a past tense: "why we need it".
    if (pv && !Q_ADVERB.has(pv[2]) && !Q_PAST.has(pv[2]) && !/(?:[^e]ed|ing|ly)$/.test(pv[2])) {
      const [, subj, verb, tail] = pv;
      if (/^(?:i|you|we|they)$/i.test(subj)) return `${lead}${wh} do ${pron(subj)} ${verb}${tail}?`;
      if (/[^s]ses$/.test(verb)) return explain; // "focuses" vs "uses": no safe base form
      // "flies" -> "fly" but "dies" -> "die".
      const base = verb === "has" ? "have" : verb.replace(/(sh|ch|x|ss|z|o)es$/, "$1").replace(/(\p{Ll}{2})ies$/u, "$1y").replace(/([^s])s$/, "$1");
      if (base !== verb) return `${lead}${wh} does ${pron(subj)} ${base}${tail}?`;
    }
    // Anything else ("how my savings account grows") stays a statement and becomes a request.
    return explain;
  });
}

// "I need to write an email to my boss. Can you write it for me?" -> "Write an email to my boss."
// The intent sentence becomes the request; the bare "Write it." after it goes.
const DO_VERBS = "write|create|make|build|draft|design|compose|generate|code|prepare|plan";
const DO_IT_RE = new RegExp(`^(${DO_VERBS})[ \\t]+(?:it|one|that|this)(?:[ \\t]+for me)?([^.!?]*?)[ \\t]*([.!?]*)$`, "i");
const INTENT_RE = new RegExp(`(^[ \\t]*|,?[ \\t]+and[ \\t]+)I (?:need|want|have|would like|${A}d like) to (?:${DO_VERBS})[ \\t]+(?=\\S)`, "i");

function mergeDeferredRequests(text) {
  return text.split("\n").map((para) => {
    const parts = para.match(/[^.!?]+[.!?]*/g);
    if (!parts || parts.length < 2) return para;
    for (let i = 1; i < parts.length; i++) {
      const lead = parts[i].match(/^\s*/)[0];
      const doIt = parts[i].slice(lead.length).match(DO_IT_RE);
      if (!doIt) continue;
      const tail = doIt[2].trim();
      const lang = tail.match(/^in ([A-Z][\w+#.]*)$/); // "Write that in Python" -> "a Python function"
      if (tail && !lang) continue; // "Make it sound formal" is a property, not the request
      for (let j = i - 1; j >= Math.max(0, i - 2); j--) {
        const intent = parts[j].match(INTENT_RE);
        if (!intent || parts[j].includes(PH_OPEN)) continue;
        const verb = doIt[1][0].toUpperCase() + doIt[1].slice(1).toLowerCase();
        const head = intent[1].trim() === "" ? intent[1] : ". ";
        let after = parts[j].slice(intent.index + intent[0].length);
        if (/^(?:it|them|this|that|one|something)(?![\w'’])/i.test(after)) continue; // nothing to carry over
        const det = after.match(/^(an?|the) /i);
        if (lang && !det) break;
        if (lang) after = `${/^the$/i.test(det[1]) ? det[1] : /^[AEIOU]/.test(lang[1]) ? "an" : "a"} ${lang[1]} ${after.slice(det[0].length)}`;
        parts[j] = parts[j].slice(0, intent.index) + head + verb + " " + after;
        parts[i] = "";
        break;
      }
    }
    return parts.join("");
  }).join("\n");
}

// Sentence-case what deletions and sloppy typing left lowercase: "she likes x. we don't" and "i".
const ABBREV_BEFORE = /(?:(?<![\w])(?:e\.g|i\.e|etc|vs|cf|approx|al)\.|\.\.\.)[ \t]+$/i;
const I_VERBS = "am|was|have|had|do|did|don['’]t|didn['’]t|can|can['’]t|could|would|will|should|need|want|wanted|think|know|tried|try|like|love|just|really|also|always|never|still|got|get|thought|guess|mean|keep|use|used|see|feel|hope|wonder|wish|plan|work|live|believe|found|made|wrote|read|said|only";
// Sentence case only when the writer never used it, so "Run it. npm test fails" keeps "npm".
// shortcut: all-lowercase input still turns "npm install fails" into "Npm install fails"; add a known-commands list if users complain.
function fixCase(text, sloppy) {
  if (sloppy) text = text.replace(/(^|[.!?][ \t]+)(\p{Ll}[\p{Ll}'’]*)(?=[ \t,;:!?]|\.(?!\w)|$)/gu, (m, p, word, off, whole) =>
    p && ABBREV_BEFORE.test(whole.slice(0, off + p.length)) ? m : p + word[0].toUpperCase() + word.slice(1));
  return text
    .replace(new RegExp(`(?<![\\w'’./\\\\-])i(?=['’](?:m|ve|d|ll)(?![\\w'’])|[ \\t]+(?:${I_VERBS})(?![\\w'’]))`, "g"), "I")
    // "when i click", "where do i start"; not "for i in range" or "if i is 0".
    .replace(/(?<=(?:^|[ \t])(?:when|if|do|did|can|could|should|would|will|and|but|so|because|where|how|why|what|then|until|before|after|once)[ \t]+)i(?=[ \t]+(?!(?:in|is)(?![\w'’]))\p{Ll})/giu, "I");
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
    .replace(/[\uE000-\uE003]/g, "")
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
  t = applyRules(t, APOLOGIES);
  if (full) t = applyRules(t, FILLERS);
  t = applyRules(t, OPENERS);
  t = applyRules(t, SIGNOFFS);
  t = applyRules(t, POLITENESS);
  if (full) t = applyRules(t, ASKS);
  if (full) t = applyRules(t, WORDY);
  if (level === "aggressive") t = applyRules(t, TELEGRAPHIC);

  t = resolveMarks(t);
  t = tidy(t);
  const sloppy = !/(?:^|[.!?][ \t]+)\p{Lu}/u.test(shielded);
  if (full) t = tidy(fixCase(mergeDeferredRequests(repairQuestions(tightenRequests(dedupeSentences(t)))), sloppy));
  t = t.split(QMARK).join("");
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
