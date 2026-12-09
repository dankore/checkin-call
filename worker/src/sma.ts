import { InvokeCommand, LambdaClient } from "@aws-sdk/client-lambda";
import type { Call, Person } from "../../src/lib/types.ts";
import { db, getCall, getPerson, moveCall, patchCall } from "./db.ts";
import { env } from "./env.ts";
import { handleMissed } from "./missed.ts";
import { raiseAlert } from "./notify.ts";

/** The SIP media application event, trimmed to the fields we read. */
export type SmaEvent = {
  SchemaVersion: string;
  InvocationEventType: string;
  ActionData?: {
    Type?: string;
    Parameters?: { Arguments?: Record<string, string>; [k: string]: unknown };
    ReceivedDigits?: string;
    RecordingDestination?: { BucketName?: string; Key?: string };
    ErrorType?: string;
    ErrorMessage?: string;
  };
  CallDetails: {
    TransactionId: string;
    TransactionAttributes?: Record<string, string>;
    Participants: { CallId: string; ParticipantTag: string; Status?: string; Direction?: string }[];
  };
};

type Attrs = { callId?: string; phase?: "consent" | "gate" | "questions" | "bye"; q?: string };
type Action = { Type: string; Parameters?: Record<string, unknown> };

const lambda = new LambdaClient({});

function xml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]!);
}

function speech(person: Person | null, ssmlBody: string) {
  return {
    Text: `<speak>${ssmlBody}</speak>`,
    TextType: "ssml",
    Engine: "neural",
    LanguageCode: "en-US",
    VoiceId: person?.voice ?? "Joanna",
  };
}

function speak(callId: string, person: Person | null, ssmlBody: string): Action {
  return { Type: "Speak", Parameters: { CallId: callId, ...speech(person, ssmlBody) } };
}

function askDigit(callId: string, person: Person, ssmlBody: string, regex: string): Action {
  return {
    Type: "SpeakAndGetDigits",
    Parameters: {
      CallId: callId,
      InputDigitsRegex: regex,
      SpeechParameters: speech(person, ssmlBody),
      FailureSpeechParameters: speech(person, "Sorry, I didn't catch that."),
      MinNumberOfDigits: 1,
      MaxNumberOfDigits: 1,
      TerminatorDigits: ["#"],
      InBetweenDigitsDurationInMilliseconds: 3000,
      Repeat: 2,
      RepeatDurationInMilliseconds: 7000,
    },
  };
}

function record(callId: string, call: Call, index: number): Action {
  return {
    Type: "RecordAudio",
    Parameters: {
      CallId: callId,
      DurationInSeconds: 30,
      SilenceDurationInSeconds: 3,
      SilenceThreshold: 200,
      RecordingTerminators: ["#"],
      RecordingDestination: { Type: "S3", BucketName: env.bucket, Prefix: `calls/${call.id}/q${index}-` },
    },
  };
}

const hangup = (): Action => ({ Type: "Hangup", Parameters: { SipResponseCode: "0" } });

function respond(actions: Action[], attrs: Attrs) {
  const clean = Object.fromEntries(Object.entries(attrs).filter(([, v]) => v !== undefined)) as Record<string, string>;
  return { SchemaVersion: "1.0", Actions: actions, TransactionAttributes: clean };
}

const CLOSING =
  'Thank you. <break time="300ms"/> I\'ll pass that along. If you ever need help right away, call nine one one, or nine eight eight for crisis support. <break time="300ms"/> Take care. Goodbye.';

function questionActions(callId: string, call: Call, person: Person, index: number): Action[] {
  const lead = index === 0 ? 'After each question, just talk, and pause when you\'re done. <break time="400ms"/> ' : "";
  return [speak(callId, person, `${lead}${xml(person.questions[index])}`), record(callId, call, index)];
}

async function resolveCallId(event: SmaEvent, attrs: Attrs): Promise<string | undefined> {
  if (attrs.callId) return attrs.callId;
  const fromArgs = event.ActionData?.Parameters?.Arguments?.callId;
  if (fromArgs) return fromArgs;
  const { data } = await db()
    .from("calls")
    .select("id")
    .eq("transaction_id", event.CallDetails.TransactionId)
    .maybeSingle();
  return (data as { id: string } | null)?.id;
}

export async function handleSma(event: SmaEvent) {
  const type = event.InvocationEventType;
  const attrs: Attrs = { ...(event.CallDetails.TransactionAttributes ?? {}) };
  const callId = event.CallDetails.Participants?.[0]?.CallId;

  if (type === "NEW_INBOUND_CALL") {
    return respond(
      [
        { Type: "Pause", Parameters: { CallId: callId, DurationInMilliseconds: 500 } },
        speak(
          callId,
          null,
          "Hi, you've reached CheckIn Call. This number only places scheduled check-in calls that a family member set up. If you'd like to stop these calls, answer the next one and press 2. Goodbye.",
        ),
        hangup(),
      ],
      {},
    );
  }

  attrs.callId = await resolveCallId(event, attrs);
  const call = attrs.callId ? await getCall(attrs.callId) : null;
  const person = call ? await getPerson(call.person_id) : null;

  if (type === "NEW_OUTBOUND_CALL" || type === "RINGING") return respond([], attrs);

  if (!call || !person) {
    console.error("call not found", attrs, event.CallDetails.TransactionId);
    return respond(type === "HANGUP" ? [] : [hangup()], attrs);
  }

  switch (type) {
    case "CALL_ANSWERED": {
      await moveCall(call.id, ["dialing", "queued"], {
        status: "in_progress",
        answered_at: new Date().toISOString(),
      });
      const name = xml(person.name);
      const from = xml(person.from_name);
      if (person.consent_status === "granted") {
        attrs.phase = "gate";
        return respond(
          [
            askDigit(
              callId,
              person,
              `Hi ${name}, this is your check-in call from ${from}. <break time="300ms"/> Press 1 when you're ready.`,
              "^1$",
            ),
          ],
          attrs,
        );
      }
      attrs.phase = "consent";
      return respond(
        [
          askDigit(
            callId,
            person,
            `Hi ${name}. This is CheckIn Call, phoning for ${from}. <break time="300ms"/> ${from} set up short check-in calls so they know you're doing okay. Your answers are recorded, and a summary is shared with ${from}. <break time="400ms"/> To agree, press 1. If you'd rather not get these calls, press 2.`,
            "^[12]$",
          ),
        ],
        attrs,
      );
    }

    case "ACTION_SUCCESSFUL": {
      const action = event.ActionData?.Type;
      if (action === "SpeakAndGetDigits") {
        const digit = event.ActionData?.ReceivedDigits;
        if (attrs.phase === "consent" && digit === "2") {
          await db().from("people").update({ consent_status: "declined", active: false }).eq("id", person.id);
          await moveCall(call.id, ["in_progress"], { status: "declined", ended_at: new Date().toISOString() });
          await raiseAlert(
            person,
            call,
            "info",
            `${person.name} declined check-in calls`,
            `${person.name} pressed 2 on the first call, so CheckIn Call won't call them again. It may help to talk with them about it.`,
          );
          attrs.phase = "bye";
          return respond(
            [speak(callId, person, "Okay. We won't call you again. Take care. Goodbye."), hangup()],
            attrs,
          );
        }
        if (attrs.phase === "consent") {
          await db()
            .from("people")
            .update({ consent_status: "granted", consent_at: new Date().toISOString() })
            .eq("id", person.id);
        }
        attrs.phase = "questions";
        attrs.q = "0";
        return respond(questionActions(callId, call, person, 0), attrs);
      }
      if (action === "RecordAudio") {
        const index = Number(attrs.q ?? 0);
        const key = event.ActionData?.RecordingDestination?.Key;
        await saveAnswer(call.id, person, index, key);
        return next(callId, call, person, index, attrs);
      }
      return respond([], attrs);
    }

    case "ACTION_FAILED": {
      const action = event.ActionData?.Type;
      console.warn("action failed", action, event.ActionData?.ErrorType, event.ActionData?.ErrorMessage);
      if (action === "SpeakAndGetDigits") {
        attrs.phase = "bye";
        return respond(
          [speak(callId, person, "I'll try again a little later. Goodbye."), hangup()],
          attrs,
        );
      }
      if (action === "RecordAudio" && attrs.phase === "questions") {
        const index = Number(attrs.q ?? 0);
        await saveAnswer(call.id, person, index, undefined);
        return next(callId, call, person, index, attrs);
      }
      return respond([hangup()], attrs);
    }

    case "HANGUP": {
      await finish(call, person);
      return respond([], attrs);
    }

    default:
      return respond([], attrs);
  }
}

function next(callId: string, call: Call, person: Person, index: number, attrs: Attrs) {
  if (index + 1 < person.questions.length) {
    attrs.q = String(index + 1);
    return respond(questionActions(callId, call, person, index + 1), attrs);
  }
  attrs.phase = "bye";
  return respond([speak(callId, person, CLOSING), hangup()], attrs);
}

async function saveAnswer(callRowId: string, person: Person, index: number, audioKey: string | undefined) {
  const fresh = await getCall(callRowId);
  const answers = [...(fresh?.answers ?? [])].filter((a) => a.question !== person.questions[index]);
  answers.push({ question: person.questions[index], ...(audioKey ? { audio_key: audioKey } : {}) });
  await patchCall(callRowId, { answers });
}

/** The line is down: decide what this attempt was and hand it on. */
export async function finish(call: Call, person: Person) {
  const now = new Date().toISOString();
  const fresh = (await getCall(call.id)) ?? call;
  if (fresh.status === "in_progress" && fresh.answers.length > 0) {
    const moved = await moveCall(call.id, ["in_progress"], { status: "recorded", ended_at: now });
    if (moved) await startProcessing(call.id);
    return;
  }
  if (fresh.status === "in_progress" || fresh.status === "dialing") {
    const moved = await moveCall(call.id, ["in_progress", "dialing"], { status: "no_answer", ended_at: now });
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
