import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import type { Answer, Call, Person, Turn } from "../../src/lib/types.ts";
import { db, getCall, getPerson, moveCall, patchCall } from "./db.ts";
import { trackServer } from "./analytics.ts";
import { env } from "./env.ts";
import { raiseAlert, sendSummary } from "./notify.ts";
import { safetyFlags } from "./safety.ts";

const bedrock = new BedrockRuntimeClient({});

type Assessment = {
  summary: string;
  mood: number;
  energy: number;
  concern: "none" | "watch" | "urgent";
  flags: string[];
  change_note: string;
};

const INSTRUCTIONS = `You write the short report a family member reads after an automated check-in phone call with someone they care about.
Write for the family member, about the person, in plain warm English, third person, using the person's first name.
Be faithful to what was said. Never invent facts. If an answer is empty, it means they said nothing.
The words come from speech-to-text, which can mishear or cut words. Each question shows the words heard and,
when the call understood it, the meaning. Trust the meaning and the full conversation over the raw words,
and when the person corrected something, trust the correction. If an answer is still unclear, say it was unclear;
never turn an unclear answer into a good one.
Return ONLY a JSON object with these keys:
- "summary": two sentences at most, the most useful things to know (how they are, anything they need).
- "mood": integer 1 (very low) to 5 (great), from what they said and how they said it.
- "energy": integer 1 (exhausted) to 5 (lively).
- "concern": "urgent" if there is any sign of danger, self-harm, a fall, chest pain, trouble breathing, a medical emergency, or abuse; "watch" if something deserves a call from the family soon (money trouble, loneliness, pain getting worse, skipped medicine, low mood); otherwise "none".
- "flags": up to 4 very short phrases (3 words max each) for things the family should notice, or [].
- "change_note": one short sentence comparing today with the recent calls listed (for example "More tired than usual" or "Mood steady"), or "" if there are no recent calls.`;

async function assess(person: Person, answers: Answer[], turns: Turn[], history: Call[]): Promise<Assessment> {
  const recent = history
    .map((c) => `- ${c.created_at.slice(0, 10)}: mood ${c.mood ?? "?"}/5, ${c.summary ?? ""}`)
    .join("\n");
  const prompt = [
    `Person: ${person.name}. The family member who set up the calls: ${person.from_name}.`,
    person.notes ? `Context from the family: ${person.notes}` : "",
    "",
    "Today's call, question by question:",
    ...answers.map(
      (a) =>
        `Q: ${a.question}\nHeard: ${a.transcript || "(no answer)"}${a.meaning ? `\nMeaning: ${a.meaning}` : ""}`,
    ),
    "",
    turns.length ? "The whole conversation:" : "",
    ...turns.map((t) => `${t.who === "caller" ? "CheckIn Call" : person.name}: ${t.text}`),
    "",
    recent ? `Recent calls, newest first:\n${recent}` : "Recent calls: none (this is the first).",
  ]
    .filter((l) => l !== null)
    .join("\n");

  const out = await bedrock.send(
    new ConverseCommand({
      modelId: env.modelId,
      system: [{ text: INSTRUCTIONS }],
      messages: [{ role: "user", content: [{ text: prompt }] }],
      inferenceConfig: { maxTokens: 500, temperature: 0.2 },
    }),
  );
  const text = out.output?.message?.content?.map((c) => c.text ?? "").join("") ?? "";
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`model returned no JSON: ${text.slice(0, 200)}`);
  const raw = JSON.parse(match[0]) as Partial<Assessment>;
  const clamp = (n: unknown) => Math.min(5, Math.max(1, Math.round(Number(n) || 3)));
  return {
    summary: String(raw.summary ?? "").slice(0, 600),
    mood: clamp(raw.mood),
    energy: clamp(raw.energy),
    concern: raw.concern === "urgent" || raw.concern === "watch" ? raw.concern : "none",
    flags: Array.isArray(raw.flags) ? raw.flags.map(String).slice(0, 4) : [],
    change_note: String(raw.change_note ?? "").slice(0, 200),
  };
}

export async function processCall(callId: string) {
  const claimed = await moveCall(callId, ["recorded"], { status: "processing" });
  if (!claimed) return;
  const person = await getPerson(claimed.person_id);
  if (!person) return;

  try {
    const answers: Answer[] = person.questions.map(
      (question) => claimed.answers.find((a) => a.question === question) ?? { question, transcript: "" },
    );
    await patchCall(callId, { answers });

    const { data: history } = await db()
      .from("calls")
      .select("*")
      .eq("person_id", person.id)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(10);

    const heard = answers.some((a) => a.transcript);
    const result: Assessment = heard
      ? await assess(person, answers, claimed.turns ?? [], (history ?? []) as Call[])
      : {
          summary: `${person.name} answered the call but didn't say anything we could hear.`,
          mood: 3,
          energy: 3,
          concern: "watch",
          flags: ["No answers heard"],
          change_note: "",
        };

    const spoken = [
      ...answers.map((a) => a.transcript ?? ""),
      ...(claimed.turns ?? []).filter((t) => t.who === "person").map((t) => t.text),
    ];
    const safety = safetyFlags(spoken.join(" \n "));
    if (safety.length) {
      result.concern = "urgent";
      result.flags = [...new Set([...safety, ...result.flags])].slice(0, 4);
    }

    const done = await moveCall(callId, ["processing"], { status: "completed", ...result });
    if (!done) return;
    await trackServer("Call completed", {
      template: person.template,
      reason: claimed.reason,
      concern: result.concern,
      mood: result.mood,
      answered: answers.filter((a) => a.transcript).length,
      questions: answers.length,
      safety_word: safety.length > 0,
    });
    await sendSummary(person, done).catch((e) => console.error("summary email failed", e));
    if (result.concern !== "none") {
      await raiseAlert(
        person,
        done,
        result.concern === "urgent" ? "urgent" : "watch",
        result.concern === "urgent" ? `${person.name} may need you now` : `${person.name}: worth a call`,
        result.summary,
      );
    }
  } catch (e) {
    console.error("processing failed", callId, e);
    const fresh = await getCall(callId);
    if (fresh?.status === "processing") {
      await patchCall(callId, {
        status: "completed",
        summary: `${person.name} answered the call. We couldn't write a summary this time, so open the call to read what they said.`,
        error: String((e as Error).message ?? e).slice(0, 300),
      });
    }
  }
}
