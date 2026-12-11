import { BedrockRuntimeClient, ConverseCommand, type ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import type { Answer, Person, Turn } from "../../src/lib/types.ts";
import { safetyFlags } from "./safety.ts";

const bedrock = new BedrockRuntimeClient({});
export const BRAIN_MODEL = process.env.BRAIN_MODEL_ID ?? "us.anthropic.claude-haiku-4-5-20251001-v1:0";
const TIME_LIMIT_MS = Number(process.env.BRAIN_TIME_LIMIT_MS ?? 4000);

/** Extra turns (follow-ups, check-backs) allowed on one question, and on the whole call. */
export const MAX_FOLLOW_UPS = 2;
export const MAX_EXTRA_TURNS = 6;

export type Decision = "next" | "follow_up" | "clarify" | "end";

export type TurnInput = {
  person: Pick<Person, "name" | "from_name" | "notes" | "questions">;
  /** The agenda question being answered (0-based). */
  index: number;
  /** Follow-ups already asked on this question. */
  followUps: number;
  /** The call so far, ending with what the caller last said. */
  turns: Turn[];
  answers: Answer[];
  /** What the person just said, best guess first, then other hearings from speech-to-text. */
  heard: string[];
};

export type TurnResult = {
  say: string;
  decision: Decision;
  /** Updated meanings, by agenda index: the current answer and any earlier one they corrected. */
  meanings: { index: number; meaning: string }[];
  /** Where the answer came from: the model, the safety rule, or the plain fallback. */
  source: "model" | "safety" | "fallback";
};

const RULES = `You are the voice of CheckIn Call, a short automated phone check-in that a family member set up.
You talk with the person on the phone, one turn at a time. Your words are read aloud by a speech engine.

How to speak:
- Warm, plain, natural English. One or two short sentences, under 30 words. No lists, emojis or dashes.
- Sound like a kind person who is really listening: mention what they actually said. Vary your words.
- Use their name at most once every few turns, not in every reply.
- Never give medical, legal or money advice. Never offer to do anything (reminders, calling back, sending help).
  Only say you will pass something along to the family member when it is a worry, not after every answer.
- Never claim to be a person. If asked, say you are an automated check-in call set up by the family member.

Understand what they mean, not just the words:
- Watch for negation. "Not great", "not so good", "I'm not fine" mean they are NOT doing well.
- Only say "glad", "good" or "great" when what they said is clearly positive.
- Speech-to-text often mishears or cuts words. You get its best guess and other possible hearings.
  If the meaning is unclear, cut off, or could be the opposite, do not guess: check back with one short question.
  Phrase a check-back so a one-word answer is clear: offer the two choices
  ("Sorry, I didn't catch that. Are you feeling good today, or not so good?"),
  never a negative question that a bare "no" could answer either way.
- If the other possible hearings would change the meaning (one has "not" or "no" and another doesn't, or one is
  good news and another bad), the answer is unclear: choose "clarify", never pick the happy one.
- An answer may belong to an earlier question, or answer your check-back. Read the whole conversation.
- If they correct anything they said earlier, on any question, believe the correction, say you understand
  ("Oh, I'm sorry, I heard that wrong. You're not feeling great."), and update that question's meaning.
- If they ask you something (to repeat, who is calling, what this is), answer briefly, then ask the current question again.

Pick a decision:
- "next": the current question has a clear enough answer. Say ONLY a short acknowledgement of what they said,
  with no question. The next agenda question is asked automatically right after your words, so never ask it
  yourself or announce it ("let's move on").
- "follow_up": the answer is worrying or vague and one gentle question would help the family
  ("I'm sorry to hear that. What's been bothering you?"). Ask exactly one question. Do not follow up on fine answers.
- "clarify": you are not sure what they meant, they corrected you, or they asked you something. Ask one short question.
- "end": the last question has a clear answer and nothing is left open, or the person wants to stop or hang up.
  Say a short warm acknowledgement, or a thank you for talking. The goodbye is added automatically.

Always call the respond tool. In "meanings", give the current question's meaning whenever you learned anything,
and any earlier question they corrected. A meaning is short and faithful, in the third person
("Not feeling great today, tired."). Never invent details.`;

const TOOL = {
  name: "respond",
  description: "What to say next on the call and what you understood.",
  inputSchema: {
    json: {
      type: "object",
      properties: {
        say: { type: "string", description: "The words to speak next." },
        decision: { type: "string", enum: ["next", "follow_up", "clarify", "end"] },
        meanings: {
          type: "array",
          description: "What the person meant, per agenda question number (1-based).",
          items: {
            type: "object",
            properties: { question: { type: "integer" }, meaning: { type: "string" } },
            required: ["question", "meaning"],
          },
        },
        person_wants_to_stop: { type: "boolean", description: "True only if the person asked to stop or hang up." },
      },
      required: ["say", "decision", "meanings", "person_wants_to_stop"],
    },
  },
};

/** The situation, written out for the model. */
export function describe(input: TurnInput): string {
  const { person, index, followUps, turns, answers, heard } = input;
  const total = person.questions.length;
  const agenda = person.questions.map((q, i) => {
    const meaning = answers.find((a) => a.question === q)?.meaning;
    const mark = i === index ? " (current)" : i < index ? ` -> understood: ${meaning || "no clear answer"}` : "";
    return `${i + 1}. ${q}${mark}`;
  });
  const extra = extraTurns(turns, index);
  const left = Math.max(0, Math.min(MAX_FOLLOW_UPS - followUps, MAX_EXTRA_TURNS - extra));
  const said = turns.map((t) => `${t.who === "caller" ? "You" : person.name}: ${t.text}`);
  const [best, ...others] = heard;
  return [
    `Person on the phone: ${person.name}. Family member who set up the calls: ${person.from_name}.`,
    person.notes ? `Notes from the family: ${person.notes}` : "",
    "",
    "Agenda questions, in order:",
    ...agenda,
    "",
    `Current question: ${index + 1} of ${total}.${index + 1 === total ? " It is the last one." : ""}`,
    left > 0
      ? `You may ask up to ${left} more follow-up or check-back question${left === 1 ? "" : "s"} on it.`
      : `No follow-ups left on this question: choose "next" or "end".`,
    "",
    "Conversation so far:",
    ...(said.length ? said : ["(nothing yet)"]),
    "",
    `${person.name} just said (speech-to-text best guess): "${best ?? ""}"`,
    others.length ? `Other possible hearings: ${others.map((o) => `"${o}"`).join(", ")}` : "",
    !negationConflict(heard)
      ? ""
      : left > 0
        ? `Warning: the hearings disagree about "not" or "no", so they may have said the opposite. Do not acknowledge either meaning. Choose "clarify" and ask which one they meant.`
        : `Warning: the hearings disagree about "not" or "no" and you cannot ask again. Say only a neutral thank you, and record the meaning as unclear, naming both possibilities.`,
  ]
    .filter((l, i, all) => l !== "" || (all[i - 1] ?? "") !== "")
    .join("\n");
}

const NEGATION = /\b(not|no|never|nope|nah|nothing|none)\b|n't\b/i;

/** True when the hearings disagree about a "not" or "no", so the meaning could be the opposite. */
export function negationConflict(heard: string[]): boolean {
  const marks = new Set(heard.filter(Boolean).map((h) => NEGATION.test(h)));
  return marks.size > 1;
}

/** Person turns beyond one per agenda question answered so far. */
export function extraTurns(turns: Turn[], index: number) {
  return Math.max(0, turns.filter((t) => t.who === "person").length - index);
}

/** Drops questions from a reply, for when the code (not the model) asks what comes next. */
export function statementOnly(text: string): string {
  const sentences = text.match(/[^.!?]+[.!?]?/g) ?? [];
  return sentences
    .map((s) => s.trim())
    .filter((s) => s && !s.endsWith("?"))
    .join(" ");
}

function clean(text: string, maxWords = 40): string {
  const out = text
    .replace(/["“”*_#]/g, "")
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/\s+/g, " ")
    .trim();
  const words = out.split(" ");
  return words.length > maxWords ? words.slice(0, maxWords).join(" ") + "." : out;
}

type Raw = { say?: unknown; decision?: unknown; meanings?: unknown; person_wants_to_stop?: unknown };

/** Turns the model's raw output into a safe result: valid decision, within the limits, speakable. */
export function settle(raw: Raw, input: TurnInput): TurnResult {
  const { person, index, followUps, turns } = input;
  const last = index + 1 >= person.questions.length;
  let decision: Decision = ["next", "follow_up", "clarify", "end"].includes(raw.decision as string)
    ? (raw.decision as Decision)
    : "next";
  let say = clean(String(raw.say ?? ""));

  const asking = decision === "follow_up" || decision === "clarify";
  const spent = followUps >= MAX_FOLLOW_UPS || extraTurns(turns, index) >= MAX_EXTRA_TURNS;
  if (asking && (spent || !say.includes("?"))) decision = last ? "end" : "next";
  if (decision === "end" && !last && raw.person_wants_to_stop !== true) decision = "next";
  if (decision === "next" && last) decision = "end";
  if (decision === "next" || decision === "end") say = statementOnly(say);
  if (!say) say = "Okay, thank you.";

  let meanings = (Array.isArray(raw.meanings) ? raw.meanings : [])
    .map((m) => ({ index: Number(m?.question) - 1, meaning: clean(String(m?.meaning ?? ""), 60) }))
    .filter((m) => Number.isInteger(m.index) && m.index >= 0 && m.index <= index && m.meaning);
  if (decision !== "follow_up" && decision !== "clarify" && negationConflict(input.heard)) {
    const [a, b] = [input.heard[0], input.heard.find((h) => NEGATION.test(h) !== NEGATION.test(input.heard[0]))];
    meanings = [
      ...meanings.filter((m) => m.index !== index),
      { index, meaning: `Unclear: could be "${a}" or "${b}".` },
    ];
  }
  return { say, decision, meanings, source: "model" };
}

/** Safe replies that need no model: safety words, silence, or a model that did not answer in time. */
export function scripted(input: TurnInput, source: "safety" | "fallback"): TurnResult {
  const last = input.index + 1 >= input.person.questions.length;
  const decision: Decision = last ? "end" : "next";
  if (source === "safety") {
    return {
      say: `I'm so sorry to hear that. I'll let ${input.person.from_name || "your family"} know right away.`,
      decision,
      meanings: [{ index: input.index, meaning: input.heard[0] }],
      source,
    };
  }
  return { say: input.heard[0] ? "Okay, thank you." : "", decision, meanings: [], source };
}

type Send = (command: ConverseCommand, signal: AbortSignal) => Promise<ConverseCommandOutput>;
const send: Send = (command, signal) => bedrock.send(command, { abortSignal: signal });

function parse(out: ConverseCommandOutput): Raw {
  const content = out.output?.message?.content ?? [];
  const tool = content.find((c) => c.toolUse)?.toolUse?.input;
  if (tool && typeof tool === "object") return tool as Raw;
  const text = content.map((c) => c.text ?? "").join("");
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`no tool call: ${text.slice(0, 120)}`);
  return JSON.parse(match[0]) as Raw;
}

/** One turn of the conversation: understand what they said and decide what to say next. */
export async function nextTurn(input: TurnInput, opts: { model?: string; sender?: Send } = {}): Promise<TurnResult> {
  const heard = input.heard.filter(Boolean);
  if (!heard.length) return scripted(input, "fallback");
  if (safetyFlags(heard.join(" \n ")).length) return scripted(input, "safety");
  try {
    const out = await (opts.sender ?? send)(
      new ConverseCommand({
        modelId: opts.model ?? BRAIN_MODEL,
        system: [{ text: RULES }],
        messages: [{ role: "user", content: [{ text: describe({ ...input, heard }) }] }],
        toolConfig: { tools: [{ toolSpec: TOOL }], toolChoice: { tool: { name: TOOL.name } } },
        inferenceConfig: { maxTokens: 300, temperature: 0.3 },
      }),
      AbortSignal.timeout(TIME_LIMIT_MS),
    );
    return settle(parse(out), { ...input, heard });
  } catch (e) {
    console.warn("brain fell back", (e as Error).name, (e as Error).message?.slice(0, 120));
    return scripted(input, "fallback");
  }
}

/** Applies a turn to the stored answers: words heard go to the current question, meanings wherever they belong. */
export function mergeAnswers(questions: string[], answers: Answer[], index: number, heard: string, result: TurnResult) {
  const byQuestion = new Map(answers.map((a) => [a.question, { ...a }]));
  const current = questions[index];
  if (current !== undefined && heard) {
    const prev = byQuestion.get(current) ?? { question: current };
    prev.transcript = prev.transcript ? `${prev.transcript} / ${heard}` : heard;
    byQuestion.set(current, prev);
  }
  for (const m of result.meanings) {
    const q = questions[m.index];
    if (q === undefined) continue;
    byQuestion.set(q, { ...(byQuestion.get(q) ?? { question: q }), meaning: m.meaning });
  }
  return questions.filter((q) => byQuestion.has(q)).map((q) => byQuestion.get(q)!);
}
