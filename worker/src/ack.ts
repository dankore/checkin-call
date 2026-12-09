import { BedrockRuntimeClient, ConverseCommand } from "@aws-sdk/client-bedrock-runtime";
import { safetyFlags } from "./safety.ts";

const bedrock = new BedrockRuntimeClient({});
const MODEL = process.env.ACK_MODEL_ID ?? "us.amazon.nova-micro-v1:0";
const TIME_LIMIT_MS = 1500;

const INSTRUCTIONS = `You are the friendly voice on a short automated check-in phone call.
The person just answered one question. Reply with ONE short spoken acknowledgement, 4 to 12 words,
that mentions a specific detail they said, so they know you listened. Warm, natural, plain English.
Never ask a question. Never give advice or judge their answer (do not say whether something is good or bad
for them). Never promise anything. Never mention being an AI.
Examples:
Answer: "pretty good, kids are in school, I have a meeting soon" -> Glad you're doing well. Good luck with the meeting.
Answer: "I got about five hours of sleep" -> Five hours, got it. Thanks for telling me.
Answer: "no, I don't need anything" -> Okay, good to hear you're all set.
Answer: "my knee has been hurting more" -> Sorry your knee is hurting more. I'll pass that along.
Only if the answer makes no sense at all, reply: Okay, thank you.
Reply with the words only.`;

/** Keeps the model's reply to one short, speakable sentence with no question in it. */
export function tidyAck(text: string): string {
  const clean = text
    .replace(/["“”*_#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  const sentences = clean.match(/[^.!?]+[.!?]?/g) ?? [];
  const kept = sentences.map((s) => s.trim()).filter((s) => s && !s.endsWith("?"));
  let out = kept.slice(0, 2).join(" ");
  if (out.split(" ").length > 18) out = out.split(" ").slice(0, 18).join(" ") + ".";
  return out;
}

/** A one-line reply to what they just said. Falls back to plain thanks rather than keep the caller waiting. */
export async function acknowledge(question: string, answer: string, from: string): Promise<string> {
  if (!answer) return "";
  if (safetyFlags(answer).length) return `I'm sorry to hear that. I'll let ${from || "your family"} know right away.`;
  try {
    const out = await bedrock.send(
      new ConverseCommand({
        modelId: MODEL,
        system: [{ text: INSTRUCTIONS }],
        messages: [{ role: "user", content: [{ text: `Question: ${question}\nTheir answer: ${answer}` }] }],
        inferenceConfig: { maxTokens: 40, temperature: 0.5 },
      }),
      { abortSignal: AbortSignal.timeout(TIME_LIMIT_MS) },
    );
    const text = tidyAck(out.output?.message?.content?.map((c) => c.text ?? "").join("") ?? "");
    return text || "Thank you.";
  } catch (e) {
    console.warn("ack fell back", (e as Error).name);
    return "Thank you.";
  }
}
