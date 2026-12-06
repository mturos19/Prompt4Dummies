// Compression benchmark: realistic sloppy prompts, token savings per level.
//   node tools/bench.mjs            summary table
//   node tools/bench.mjs -v [level] every output (default level: balanced)
import { compress, estimateTokens } from "../lib/compressor.js";

export const CORPUS = [
  "hey chatgpt!! so basically i was wondering if you could pls help me write a python script that reads a csv file and stuff lol thanks in advance!!",
  "Hi Claude, I hope you're doing well! I have a quick question: what is the difference between a list and a tuple in Python? Thank you so much for your help!",
  "Hello! Could you please explain to me in simple terms how the internet works? I'm not very technical so please keep it simple. Thanks!",
  "ok so i have this code and its not working and i dont know why. can you take a look at it and tell me what is wrong with it?\n```js\nconst x = [1,2,3].map(n => n * 2\n```",
  "I was hoping you could help me out with something. I need to write an email to my boss asking for a day off next Friday because I have a doctor's appointment. Can you write it for me? It should be professional but not too formal.",
  "So I'm working on a React app and I'm trying to figure out how to make a component re-render when the state changes. I've tried a bunch of things but nothing seems to work. Do you have any idea what I might be doing wrong?",
  "can u give me some ideas for a birthday party for my 7 year old daughter? she really likes unicorns and rainbows and stuff like that. we don't have a huge budget so nothing too expensive pls",
  "Please write me a cover letter for a software engineering internship at Google. I am a third year computer science student at the University of Toronto. I have experience with Java, Python and React. I would really appreciate it if you could make it sound enthusiastic but not over the top. Thanks a lot!",
  "I would like you to act as a professional translator. Please translate the following text from English to Spanish, making sure that you keep the tone friendly: \"We are so happy you joined us!\"",
  "Hey there! I'm trying to learn Spanish and I was wondering if you could make me a study plan for the next 3 months. I can study about 30 minutes a day. I'm a complete beginner. Thank you!!",
  "Can you summarize this article for me? I just need the main points, nothing too detailed. Here it is: The city council voted on Tuesday to approve a new budget that increases funding for public transit by 15 percent.",
  "what are some good exercises that i can do at home without any equipment? i want to lose weight and build some muscle at the same time if that's possible. i'm a beginner by the way",
  "I need you to help me debug this SQL query. It is supposed to return all of the users who signed up in the last 30 days but it is returning nothing at all. Here is the query: `SELECT * FROM users WHERE created_at > NOW() - 30`",
  "Good morning! I hope this message finds you well. I am writing to ask if you could possibly help me come up with a name for my new bakery. It is a small family-owned business that specializes in sourdough bread. I would love it if the name was catchy and easy to remember. Any help would be greatly appreciated!",
  "Could you explain what a closure is in JavaScript? I've read a few articles about it but I still don't really understand it. If you could give me an example that would be great.",
  "yo can you write me a short poem about the ocean? make it like 4 lines or something. thx",
  "I'm planning a trip to Japan in April for about two weeks. I was wondering if you could give me a rough itinerary. I'm interested in food, temples, and nature. I'd prefer not to spend too much time in big cities. What do you think?",
  "Hi! So I have a job interview tomorrow for a marketing position and I'm really nervous. Could you maybe give me some tips on how to prepare and some common questions they might ask me? Thank you so so much!!",
  "Basically what I want to do is I want to create a function that takes in a list of numbers and returns the sum of all of the even numbers in the list. Can you write that in Python for me?",
  "Is there any way that you could rewrite the following paragraph so that it sounds more professional? Here's the paragraph: our team did a really good job this quarter and we hit all our goals.",
  "I have been trying to figure out for a really long time how to center a div in CSS both horizontally and vertically. I have tried using margin auto but it only works horizontally. What is the best way to do this?",
  "Can you please tell me what the capital of Australia is? I always thought it was Sydney but my friend says it's not.",
  "I want you to write a story for kids about a dragon who is afraid of fire. It should be around 500 words long and it should have a happy ending. Please make sure that the language is simple enough for a 6 year old to understand.",
  "ok so basically, I need help with my essay. It's about climate change and I need to write an introduction paragraph. Could you write one for me? It should be about 150 words and it needs to have a strong thesis statement at the end. thank you in advance",
  "Would it be possible for you to explain the difference between machine learning and deep learning? I keep hearing these terms but I don't really know what the difference is between them. Please explain it like I'm 5.",
  "hello, i am a teacher and i need some help. could you create a 10 question multiple choice quiz about the solar system for my 5th grade students? please include the answers at the end. thanks so much",
  "I'm really sorry to bother you, but I was wondering if you could help me understand how compound interest works. I'm trying to save money and I want to understand how my savings account grows over time. Sorry if this is a dumb question!",
  "Can you give me a recipe for chocolate chip cookies that doesn't use eggs? I'm allergic to eggs. Also I don't have brown sugar, only white sugar, so if you could take that into account that would be awesome.",
  "Make me a workout plan.",
  "Explain quantum entanglement in two sentences.",
];

const LEVELS = ["light", "balanced", "aggressive"];
const args = process.argv.slice(2);

if (args[0] === "-v") {
  const level = args[1] || "balanced";
  for (const p of CORPUS) {
    const out = compress(p, { level });
    const a = estimateTokens(p), b = estimateTokens(out);
    console.log(`\n[${a} → ${b}, −${Math.round(((a - b) / a) * 100)}%]\n  IN : ${p.replace(/\n/g, "⏎")}\n  OUT: ${out.replace(/\n/g, "⏎")}`);
  }
} else {
  const total = estimateTokens(CORPUS.join("\n"));
  console.log(`${CORPUS.length} prompts, ${total} tokens`);
  for (const level of LEVELS) {
    let saved = 0;
    for (const p of CORPUS) saved += estimateTokens(p) - estimateTokens(compress(p, { level }));
    console.log(`${level.padEnd(10)} saved ${String(saved).padStart(4)} tokens  (−${((saved / total) * 100).toFixed(1)}%)`);
  }
}
