// Talks with the call brain in text, without a phone, to tune the prompt and compare models:
//   AWS_REGION=us-east-1 npx tsx scripts/talk.ts                 # every scripted scenario
//   AWS_REGION=us-east-1 npx tsx scripts/talk.ts not-great       # one scenario
//   AWS_REGION=us-east-1 npx tsx scripts/talk.ts --chat          # type the answers yourself
//   BRAIN_MODEL_ID=us.anthropic.claude-haiku-4-5-20251001-v1:0 npx tsx scripts/talk.ts
// Mirrors the call: the code asks agenda questions, the brain replies, follows up or corrects.
import { createInterface } from "node:readline/promises";
import { BedrockRuntimeClient, type ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import type { Answer, Turn } from "../../src/lib/types.ts";
import { BRAIN_MODEL, mergeAnswers, nextTurn } from "../src/brain.ts";

const person = {
  name: "Baba",
  from_name: "Fatima",
  notes: "",
  questions: [
    "How did you sleep last night?",
    "Did you take your medicine today?",
    "How are you feeling today?",
    "Is there anything you need help with?",
  ],
};

/** Each reply is what speech-to-text heard; "a | b" gives Lex's other hearings. */
const SCENARIOS: Record<string, string[]> = {
  "not-great": [
    "I slept okay",
    "yes I did",
    "I'm not feeling great",
    "no no no I'm not feeling great",
    "no that's all",
  ],
  "dropped-not": [
    "I slept okay",
    "yes",
    "I am feeling great | I am not feeling great",
    "no no no, I'm not feeling great",
    "just tired, my knee hurts",
    "no",
    "no",
  ],
  "misheard": ["well I have", "today", "great great | not great | not feeling great", "no great | no not great", "no"],
  "follow-up": ["not well, my back was hurting all night", "I forgot", "tired", "maybe groceries", "no"],
  "fine": ["like a baby", "yes", "good, thank you", "no, I'm all set"],
  "correction-later": ["fine", "yes", "good", "actually wait, I didn't take my medicine today", "no"],
  "who-is-this": ["who is this?", "oh okay. I slept fine", "yes", "okay", "no"],
  "hang-up": ["I'm busy, can you call later?", "yes, bye"],
  "fall": ["I fell in the bathroom this morning", "yes", "sore", "no"],
};

const bedrock = new BedrockRuntimeClient({});
const tokens = { input: 0, output: 0, turns: 0 };
const sender = async (command: ConverseCommand, signal: AbortSignal) => {
  const out = await bedrock.send(command, { abortSignal: signal });
  tokens.input += out.usage?.inputTokens ?? 0;
  tokens.output += out.usage?.outputTokens ?? 0;
  tokens.turns += 1;
  return out;
};

async function run(name: string, replies: string[] | null) {
  console.log(`\n=== ${name} (${BRAIN_MODEL})`);
  const rl = replies ? null : createInterface({ input: process.stdin, output: process.stdout });
  let index = 0;
  let f = 0;
  let asked = person.questions[0];
  let turns: Turn[] = [];
  let answers: Answer[] = [];
  const times: number[] = [];
  for (let n = 0; n < 20; n++) {
    console.log(`  CALL : ${asked}`);
    const line = replies ? replies[n] : await rl!.question("  YOU  : ");
    if (line === undefined) {
      console.log("  (no more scripted replies)");
      break;
    }
    if (replies) console.log(`  THEM : ${line}`);
    const heard = line.split("|").map((s) => s.trim()).filter(Boolean);
    const at = new Date().toISOString();
    turns = [...turns, { who: "caller", text: asked, at }, ...(heard[0] ? [{ who: "person" as const, text: heard[0], at }] : [])];
    const start = Date.now();
    const result = await nextTurn({ person, index, followUps: f, turns, answers, heard }, { sender });
    times.push(Date.now() - start);
    answers = mergeAnswers(person.questions, answers, index, heard[0] ?? "", result);
    console.log(`         [${result.decision}, ${result.source}, ${times.at(-1)} ms]`);
    if (result.decision === "follow_up" || result.decision === "clarify") {
      asked = result.say;
      f += 1;
      continue;
    }
    if (result.decision === "end" || index + 1 >= person.questions.length) {
      console.log(`  CALL : ${result.say} I'll pass this along to ${person.from_name}. Goodbye.`);
      break;
    }
    index += 1;
    f = 0;
    asked = `${result.say} ${person.questions[index]}`.trim();
  }
  rl?.close();
  console.log("  Answers:");
  for (const a of answers) console.log(`    - ${a.question}\n      heard: ${a.transcript ?? ""}\n      meant: ${a.meaning ?? "(none)"}`);
  const avg = times.length ? Math.round(times.reduce((s, t) => s + t, 0) / times.length) : 0;
  console.log(`  Model time: average ${avg} ms, slowest ${Math.max(0, ...times)} ms`);
}

const arg = process.argv[2];
if (arg === "--chat") await run("chat", null);
else for (const [name, replies] of Object.entries(SCENARIOS)) if (!arg || arg === name) await run(name, replies);
if (tokens.turns) {
  const per = (n: number) => Math.round(n / tokens.turns);
  console.log(`\nTokens per model turn: ${per(tokens.input)} in, ${per(tokens.output)} out (${tokens.turns} turns)`);
}
