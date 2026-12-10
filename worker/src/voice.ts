import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import { countryForPhone } from "../../src/lib/countries.ts";
import type { Person } from "../../src/lib/types.ts";
import { acknowledge } from "./ack.ts";
import { trackServer } from "./analytics.ts";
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
  invocationSource: string;
  sessionState: {
    sessionAttributes?: Record<string, string>;
    intent?: { name: string };
  };
};

/**
 * What the contact flow does next. Every key is always present: the flow copies stage and tries into
 * contact attributes, branches on action, and hands q, question and from to Lex.
 */
type Step = {
  action: "digits" | "ask" | "end";
  ssml: string;
  stage: string;
  tries: string;
  q: string;
  question: string;
  from: string;
};

const lambda = new LambdaClient({});

function xml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function step(action: Step["action"], body: string, stage: string, extra: Partial<Step> = {}): Step {
  return { action, ssml: `<speak>${body}</speak>`, stage, tries: "0", q: "-1", question: "-", from: "-", ...extra };
}

/** Short goodbye with the emergency line for the country they live in. */
export function closing(person: Person) {
  const c = countryForPhone(person.phone);
  const help = c.crisis
    ? `call ${c.emergency.spoken}, or ${c.crisis.spoken} for crisis support`
    : `call ${c.emergency.spoken}`;
  return `Thanks, I'll pass that along. <break time="200ms"/> If you ever need help right away, ${help}. Take care. Goodbye.`;
}

/** The reply Lex left for the last answer, if any. */
function said(ack: string | undefined) {
  const text = (ack ?? "").trim();
  return text && text !== "-" ? `${xml(text)} <break time="150ms"/> ` : "";
}

function ask(person: Person, index: number, ack?: string): Step {
  const lead = index === 0 ? 'After each question, just talk, and pause when you\'re done. <break time="300ms"/> ' : "";
  return step("ask", `${said(ack)}${lead}${xml(person.questions[index])}`, `q${index}`, {
    q: String(index),
    question: person.questions[index],
    from: person.from_name,
  });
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
    if (index + 1 < person.questions.length) return ask(person, index + 1, attrs.ack);
    await finish(callId, person, "done");
    return step("end", `${said(attrs.ack)}${closing(person)}`, "bye");
  }

  return step("end", "Goodbye.", "bye");
}

/** Lex hands us the words for one answer: store them and think of a short reply, at the same time. */
export async function handleLexAnswer(event: LexEvent) {
  const attrs = { ...(event.sessionState.sessionAttributes ?? {}) };
  const transcript = (event.inputTranscript ?? "").trim();
  const question = attrs.question && attrs.question !== "-" ? attrs.question : "";
  const [, ack] = await Promise.all([
    attrs.callId && question
      ? saveAnswer(attrs.callId, question, transcript).catch((e) => console.error("save answer failed", e))
      : undefined,
    acknowledge(question, transcript, attrs.from === "-" ? "" : (attrs.from ?? "")),
  ]);
  attrs.ack = ack || "-";
  return {
    sessionState: {
      sessionAttributes: attrs,
      dialogAction: { type: "Close" },
      intent: { name: event.sessionState.intent?.name ?? "FallbackIntent", state: "Fulfilled" },
    },
  };
}

async function saveAnswer(callId: string, question: string, transcript: string) {
  const { data, error } = await db().from("calls").select("answers").eq("id", callId).maybeSingle();
  if (error) throw new Error(`saveAnswer: ${error.message}`);
  const answers = ((data as { answers?: { question: string }[] } | null)?.answers ?? []).filter(
    (a) => a.question !== question,
  );
  await patchCall(callId, { answers: [...answers, { question, transcript }] });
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
