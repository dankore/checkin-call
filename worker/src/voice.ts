import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { countryForPhone } from "../../src/lib/countries.ts";
import type { Person, Turn } from "../../src/lib/types.ts";
import { trackServer } from "./analytics.ts";
import { mergeAnswers, nextTurn } from "./brain.ts";
import { chargeCall } from "./credits.ts";
import { db, getCall, getPerson, moveCall, patchCall } from "./db.ts";
import { env } from "./env.ts";
import { handleMissed } from "./missed.ts";
import { raiseAlert } from "./notify.ts";

/** Amazon Connect "Invoke AWS Lambda function" event, trimmed to what we read. */
export type FlowEvent = {
  Name: "ContactFlowEvent";
  Details: {
    ContactData: { ContactId: string; Attributes?: Record<string, string> };
    Parameters?: Record<string, string>;
  };
};

/** Amazon Lex V2 code hook event, trimmed to what we read. */
export type LexEvent = {
  inputTranscript?: string;
  transcriptions?: { transcription?: string; transcriptionConfidence?: number }[];
  invocationSource: string;
  sessionState: {
    sessionAttributes?: Record<string, string>;
    intent?: { name: string };
  };
};

/**
 * What the contact flow does next. Every key is always present: the flow copies stage, tries and f into
 * contact attributes, branches on action, and hands q, f and asked (the plain words spoken) to Lex.
 */
type Step = {
  action: "digits" | "ask" | "end";
  ssml: string;
  stage: string;
  tries: string;
  q: string;
  f: string;
  asked: string;
};

const lambda = new LambdaClient({});

function xml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function step(action: Step["action"], body: string, stage: string, extra: Partial<Step> = {}): Step {
  return { action, ssml: `<speak>${body}</speak>`, stage, tries: "0", q: "-1", f: "0", asked: "-", ...extra };
}

/** Short goodbye with the emergency line for the country they live in. */
export function closing(person: Person) {
  const c = countryForPhone(person.phone);
  const help = c.crisis
    ? `call ${c.emergency.spoken}, or ${c.crisis.spoken} for crisis support`
    : `call ${c.emergency.spoken}`;
  return `I'll pass this along to ${xml(person.from_name)}. <break time="200ms"/> If you ever need help right away, ${help}. Take care. Goodbye.`;
}

/** The reply Lex left for the last answer, if any. */
function reply(ack: string | undefined) {
  const text = (ack ?? "").trim();
  return text && text !== "-" ? text : "";
}

function said(ack: string | undefined) {
  const text = reply(ack);
  return text ? `${xml(text)} <break time="150ms"/> ` : "";
}

/** Asks agenda question `index`, after the reply to the last answer. */
function ask(person: Person, index: number, ack?: string): Step {
  const lead = index === 0 ? "After each question, just talk, and pause when you're done." : "";
  const pause = lead ? ' <break time="300ms"/> ' : "";
  return step("ask", `${said(ack)}${xml(lead)}${pause}${xml(person.questions[index])}`, `q${index}`, {
    q: String(index),
    asked: [reply(ack), lead, person.questions[index]].filter(Boolean).join(" "),
  });
}

/** The model's own question (a follow-up or a check-back), still on agenda question `index`. */
function followUp(index: number, text: string, f: number): Step {
  return step("ask", xml(text), `q${index}`, { q: String(index), f: String(f), asked: text });
}

function greeting(person: Person, tries = 0) {
  const name = xml(person.name);
  const from = xml(person.from_name);
  const sorry = tries ? 'Sorry, I didn\'t catch that. <break time="300ms"/> ' : "";
  const extra = { tries: String(tries) };
  if (person.consent_status === "granted") {
    return step(
      "digits",
      `${sorry}Hi ${name}, this is your check-in call from ${from}. <break time="300ms"/> Press 1 when you're ready.`,
      "gate",
      extra,
    );
  }
  return step(
    "digits",
    `${sorry}Hi ${name}. This is CheckIn Call, phoning for ${from}. <break time="300ms"/> ${from} set up short check-in calls so they know you're doing okay. Your answers are written down, and a summary is shared with ${from}. <break time="400ms"/> To agree, press 1. If you'd rather not get these calls, press 2.`,
    "consent",
    extra,
  );
}

/** Person settings for the length of a call, so each turn costs no database round trip. */
const people = new Map<string, { person: Person; at: number }>();

async function personFor(attrs: Record<string, string>, fresh: boolean): Promise<Person | null> {
  const id = attrs.personId || (attrs.callId ? (await getCall(attrs.callId))?.person_id : undefined);
  if (!id) return null;
  const hit = people.get(id);
  if (!fresh && hit && Date.now() - hit.at < 10 * 60_000) return hit.person;
  const person = await getPerson(id);
  if (person) people.set(id, { person, at: Date.now() });
  return person;
}

/** One turn of the call: the flow reports what just happened, we say what to do next. */
export async function handleFlowStep(event: FlowEvent): Promise<Step> {
  const attrs = event.Details.ContactData.Attributes ?? {};
  const stage = attrs.stage ?? "start";
  const input = attrs.input ?? "-";
  const tries = Number(attrs.tries ?? 0);
  const callId = attrs.callId;
  const person = callId ? await personFor(attrs, stage === "start") : null;
  if (!callId || !person) {
    console.error("flow step without a call", attrs);
    return step("end", "Sorry, something went wrong on our end. Goodbye.", "bye");
  }

  if (stage === "start") {
    await moveCall(callId, ["dialing", "queued"], { status: "in_progress", answered_at: new Date().toISOString() });
    return greeting(person);
  }

  if (stage === "consent" || stage === "gate") {
    if (stage === "consent" && input === "2") {
      await db().from("people").update({ consent_status: "declined", active: false }).eq("id", person.id);
      // Not awaited: the caller is on the line.
      void trackServer("Consent declined", { template: person.template });
      const call = await moveCall(callId, ["in_progress"], { status: "declined", ended_at: new Date().toISOString() });
      if (call) {
        await raiseAlert(
          person,
          call,
          "info",
          `${person.name} declined check-in calls`,
          `${person.name} pressed 2 on the first call, so CheckIn Call won't call them again. It may help to talk with them about it.`,
        );
      }
      return step("end", "Okay. We won't call you again. Take care. Goodbye.", "bye");
    }
    if (input === "1") {
      if (stage === "consent") {
        await db()
          .from("people")
          .update({ consent_status: "granted", consent_at: new Date().toISOString() })
          .eq("id", person.id);
        void trackServer("Consent given", { template: person.template });
      }
      return ask(person, 0);
    }
    if (tries < 1) return greeting(person, tries + 1);
    await finish(callId, person, "no_answer");
    return step("end", "I'll try again a little later. Goodbye.", "bye");
  }

  const match = /^q(\d+)$/.exec(stage);
  if (match) {
    const index = Number(match[1]);
    const decision = attrs.decision ?? "-";
    const f = Number(attrs.f ?? 0) || 0;
    if ((decision === "follow_up" || decision === "clarify") && reply(attrs.ack)) {
      return followUp(index, reply(attrs.ack), f + 1);
    }
    if (decision !== "end" && index + 1 < person.questions.length) return ask(person, index + 1, attrs.ack);
    await finish(callId, person, "done");
    return step("end", `${said(attrs.ack)}${closing(person)}`, "bye");
  }

  return step("end", "Goodbye.", "bye");
}

/** Best guess first, then up to two other hearings Lex offered. */
export function hearings(event: Pick<LexEvent, "inputTranscript" | "transcriptions">): string[] {
  const all = [event.inputTranscript, ...(event.transcriptions ?? []).map((t) => t.transcription)]
    .map((t) => (t ?? "").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return [...new Set(all)].slice(0, 3);
}

/**
 * Lex hands us the words for one answer. The brain reads the whole call so far, decides what to say next,
 * and may correct an earlier answer; the flow step then speaks it.
 */
export async function handleLexAnswer(event: LexEvent) {
  const attrs = { ...(event.sessionState.sessionAttributes ?? {}) };
  const index = Number(attrs.q);
  attrs.ack = "-";
  attrs.decision = "-";
  if (attrs.callId && Number.isInteger(index) && index >= 0) {
    try {
      const turn = await converse(attrs, index, hearings(event));
      attrs.ack = turn.say || "-";
      attrs.decision = turn.decision;
    } catch (e) {
      console.error("answer turn failed", e);
    }
  }
  return {
    sessionState: {
      sessionAttributes: attrs,
      dialogAction: { type: "Close" },
      intent: { name: event.sessionState.intent?.name ?? "FallbackIntent", state: "Fulfilled" },
    },
  };
}

async function converse(attrs: Record<string, string>, index: number, heard: string[]) {
  const [call, person] = await Promise.all([getCall(attrs.callId), personFor(attrs, false)]);
  if (!call || !person || index >= person.questions.length) throw new Error("answer for an unknown call");
  const now = new Date().toISOString();
  const turns: Turn[] = [...(call.turns ?? [])];
  const asked = attrs.asked && attrs.asked !== "-" ? attrs.asked : person.questions[index];
  turns.push({ who: "caller", text: asked, at: now });
  if (heard[0]) turns.push({ who: "person", text: heard[0], at: now });

  const result = await nextTurn({
    person,
    index,
    followUps: Number(attrs.f ?? 0) || 0,
    turns,
    answers: call.answers ?? [],
    heard,
  });
  if (result.decision === "end" && result.say) turns.push({ who: "caller", text: result.say, at: now });
  await patchCall(call.id, {
    answers: mergeAnswers(person.questions, call.answers ?? [], index, heard[0] ?? "", result),
    turns: turns.slice(-80),
  });
  return result;
}

/**
 * The call is over. "done": they reached the end of the questions. "no_answer": nobody pressed a key.
 * "ended": the line dropped; it counts if they answered anything.
 */
export async function finish(callId: string, person: Person, outcome: "done" | "no_answer" | "ended") {
  const now = new Date().toISOString();
  const fresh = await getCall(callId);
  if (!fresh) return;
  const counts = outcome === "done" || (outcome === "ended" && fresh.answers.length > 0);
  if (counts && fresh.status === "in_progress") {
    const moved = await moveCall(callId, ["in_progress"], { status: "recorded", ended_at: now });
    if (moved) {
      await chargeCall(callId);
      await startProcessing(callId);
    }
    return;
  }
  if (fresh.status === "in_progress" || fresh.status === "dialing") {
    const moved = await moveCall(callId, ["in_progress", "dialing"], { status: "no_answer", ended_at: now });
    if (moved) await handleMissed(moved, person);
  }
}

export async function startProcessing(callRowId: string) {
  await lambda.send(
    new InvokeCommand({
      FunctionName: env.functionName,
      InvocationType: "Event",
      Payload: Buffer.from(JSON.stringify({ type: "process", callId: callRowId })),
    }),
  );
}
