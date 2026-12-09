import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { GetObjectCommand, S3Client } from "@aws-sdk/client-s3";
import {
  GetTranscriptionJobCommand,
  StartTranscriptionJobCommand,
  TranscribeClient,
} from "@aws-sdk/client-transcribe";
import type { Answer, Call, Person } from "../../src/lib/types.ts";
import { db, getCall, getPerson, moveCall, patchCall } from "./db.ts";
import { env } from "./env.ts";
import { raiseAlert, sendSummary } from "./notify.ts";
import { safetyFlags } from "./safety.ts";

const s3 = new S3Client({});
const transcribe = new TranscribeClient({});
const bedrock = new BedrockRuntimeClient({});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function transcribeOne(callId: string, index: number, key: string): Promise<string> {
  const job = `checkin-${callId}-q${index}-${Date.now()}`;
  const outputKey = `transcripts/${callId}/q${index}.json`;
  await transcribe.send(
    new StartTranscriptionJobCommand({
      TranscriptionJobName: job,
      LanguageCode: "en-US",
      MediaFormat: "wav",
      Media: { MediaFileUri: `s3://${env.bucket}/${key}` },
      OutputBucketName: env.bucket,
      OutputKey: outputKey,
    }),
  );
  for (let i = 0; i < 90; i++) {
    await sleep(2000);
    const { TranscriptionJob } = await transcribe.send(new GetTranscriptionJobCommand({ TranscriptionJobName: job }));
    const status = TranscriptionJob?.TranscriptionJobStatus;
    if (status === "FAILED") {
      console.warn("transcription failed", job, TranscriptionJob?.FailureReason);
      return "";
    }
    if (status === "COMPLETED") break;
  }
  const obj = await s3.send(new GetObjectCommand({ Bucket: env.bucket, Key: outputKey }));
  const json = JSON.parse(await obj.Body!.transformToString()) as {
    results?: { transcripts?: { transcript: string }[] };
  };
  return json.results?.transcripts?.map((t) => t.transcript).join(" ").trim() ?? "";
}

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
Return ONLY a JSON object with these keys:
- "summary": two sentences at most, the most useful things to know (how they are, anything they need).
- "mood": integer 1 (very low) to 5 (great), from what they said and how they said it.
- "energy": integer 1 (exhausted) to 5 (lively).
- "concern": "urgent" if there is any sign of danger, self-harm, a fall, chest pain, trouble breathing, a medical emergency, or abuse; "watch" if something deserves a call from the family soon (money trouble, loneliness, pain getting worse, skipped medicine, low mood); otherwise "none".
- "flags": up to 4 very short phrases (3 words max each) for things the family should notice, or [].
- "change_note": one short sentence comparing today with the recent calls listed (for example "More tired than usual" or "Mood steady"), or "" if there are no recent calls.`;

async function assess(person: Person, answers: Answer[], history: Call[]): Promise<Assessment> {
  const recent = history
    .map((c) => `- ${c.created_at.slice(0, 10)}: mood ${c.mood ?? "?"}/5, ${c.summary ?? ""}`)
    .join("\n");
  const prompt = [
    `Person: ${person.name}. The family member who set up the calls: ${person.from_name}.`,
    person.notes ? `Context from the family: ${person.notes}` : "",
    "",
    "Today's call:",
    ...answers.map((a) => `Q: ${a.question}\nA: ${a.transcript || "(no answer)"}`),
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
    const answers: Answer[] = await Promise.all(
      claimed.answers.map(async (a, i) => ({
        ...a,
        transcript: a.audio_key ? await transcribeOne(callId, i, a.audio_key).catch(() => "") : "",
      })),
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
      ? await assess(person, answers, (history ?? []) as Call[])
      : {
          summary: `${person.name} answered the call but didn't say anything we could hear.`,
          mood: 3,
          energy: 3,
          concern: "watch",
          flags: ["No answers heard"],
          change_note: "",
        };

    const safety = safetyFlags(answers.map((a) => a.transcript ?? "").join(" "));
    if (safety.length) {
      result.concern = "urgent";
      result.flags = [...new Set([...safety, ...result.flags])].slice(0, 4);
    }

    const done = await moveCall(callId, ["processing"], { status: "completed", ...result });
    if (!done) return;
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
