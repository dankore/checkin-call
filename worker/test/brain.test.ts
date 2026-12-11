import assert from "node:assert/strict";
import { test } from "node:test";
import type { ConverseCommand, ConverseCommandOutput } from "@aws-sdk/client-bedrock-runtime";
import type { Turn } from "../../src/lib/types.ts";
import { describe, mergeAnswers, negationConflict, nextTurn, settle, type TurnInput } from "../src/brain.ts";

const person = {
  name: "Baba",
  from_name: "Fatima",
  notes: "",
  questions: ["How did you sleep last night?", "How are you feeling today?", "Is there anything you need help with?"],
};

const at = "2026-12-11T15:00:00Z";
const turn = (who: Turn["who"], text: string): Turn => ({ who, text, at });

function input(over: Partial<TurnInput> = {}): TurnInput {
  return { person, index: 1, followUps: 0, turns: [], answers: [], heard: ["fine"], ...over };
}

/** A Bedrock stand-in that answers with one tool call and remembers the prompt. */
function model(reply: Record<string, unknown>) {
  const prompts: string[] = [];
  const sender = async (command: ConverseCommand) => {
    prompts.push(command.input.messages?.[0]?.content?.[0]?.text ?? "");
    return { output: { message: { role: "assistant", content: [{ toolUse: { toolUseId: "1", name: "respond", input: reply } }] } } } as unknown as ConverseCommandOutput;
  };
  return { sender, prompts };
}

test("'not feeling great' is never met with 'glad', and a correction fixes the earlier answer", async () => {
  // Feeling: heard as great, the other hearing had "not". The brain is warned and checks back.
  const first = model({
    say: "Sorry, I want to get that right. Are you feeling great today, or not so great?",
    decision: "clarify",
    meanings: [],
    person_wants_to_stop: false,
  });
  const heard = ["I am feeling great", "I am not feeling great"];
  const checked = await nextTurn(input({ heard }), { sender: first.sender });
  assert.equal(checked.decision, "clarify");
  assert.doesNotMatch(checked.say, /glad/i);
  assert.match(first.prompts[0], /disagree about "not"/);

  // At "anything you need help with?" they say "no, no, no, I'm not feeling great": the feeling answer is corrected.
  const later = model({
    say: "Oh, I'm sorry, I heard that wrong. What's been bothering you?",
    decision: "follow_up",
    meanings: [{ question: 2, meaning: "Not feeling great today." }],
    person_wants_to_stop: false,
  });
  const answers = [
    { question: person.questions[0], transcript: "okay", meaning: "Slept okay." },
    { question: person.questions[1], transcript: "great", meaning: "Feeling great." },
  ];
  const fixed = await nextTurn(input({ index: 2, answers, heard: ["no no no I'm not feeling great"] }), {
    sender: later.sender,
  });
  assert.equal(fixed.decision, "follow_up");
  const merged = mergeAnswers(person.questions, answers, 2, "no no no I'm not feeling great", fixed);
  assert.equal(merged[1].meaning, "Not feeling great today.");
  assert.equal(merged[2].transcript, "no no no I'm not feeling great");
});

test("hearings that disagree on 'not' are recorded as unclear when the model moves on anyway", () => {
  assert.ok(negationConflict(["feeling great", "not feeling great"]));
  assert.ok(!negationConflict(["not great", "not feeling great"]));
  const out = settle(
    { say: "Thank you.", decision: "next", meanings: [{ question: 2, meaning: "Feeling great." }] },
    input({ heard: ["great great", "not great"] }),
  );
  assert.equal(out.decision, "next");
  assert.match(out.meanings[0].meaning, /^Unclear/);
});

test("follow-ups stop at the limit, and the next question is never asked twice", () => {
  const asking = { say: "Sorry to hear that. What's wrong?", decision: "follow_up", meanings: [] };
  assert.equal(settle(asking, input({ followUps: 1 })).decision, "follow_up");
  const spent = settle(asking, input({ followUps: 2 }));
  assert.equal(spent.decision, "next");
  assert.equal(spent.say, "Sorry to hear that.");
  // Too many extra turns across the call ends a follow-up too.
  const chatty = Array.from({ length: 8 }, () => turn("person", "hmm"));
  assert.equal(settle(asking, input({ turns: chatty })).decision, "next");
  // A "next" reply with a question in it keeps only the statement.
  assert.equal(settle({ say: "Got it. How about lunch?", decision: "next" }, input()).say, "Got it.");
  // A follow-up without a question is just an acknowledgement.
  assert.equal(settle({ say: "I see.", decision: "follow_up" }, input()).decision, "next");
});

test("the call ends early only when they ask to stop", () => {
  const end = { say: "Okay.", decision: "end", meanings: [] };
  assert.equal(settle(end, input({ index: 0 })).decision, "next");
  assert.equal(settle({ ...end, person_wants_to_stop: true }, input({ index: 0 })).decision, "end");
  assert.equal(settle({ say: "Thanks.", decision: "next" }, input({ index: 2 })).decision, "end");
});

test("safety words win over the model, and a slow model falls back to plain thanks", async () => {
  let called = false;
  const safe = await nextTurn(input({ heard: ["I fell in the kitchen"] }), {
    sender: async () => {
      called = true;
      throw new Error("not reached");
    },
  });
  assert.equal(called, false);
  assert.equal(safe.source, "safety");
  assert.match(safe.say, /let Fatima know right away/);

  const slow = await nextTurn(input(), {
    sender: async (_c, signal) =>
      new Promise((_, reject) => signal.addEventListener("abort", () => reject(new Error("TimeoutError")))) as never,
  });
  assert.equal(slow.source, "fallback");
  assert.equal(slow.decision, "next");
  assert.equal(slow.say, "Okay, thank you.");
});

test("the model sees the agenda, what it understood, and the whole conversation", () => {
  const text = describe(
    input({
      answers: [{ question: person.questions[0], meaning: "Slept okay." }],
      turns: [turn("caller", person.questions[0]), turn("person", "okay"), turn("caller", person.questions[1])],
      heard: ["not so good"],
    }),
  );
  assert.match(text, /1\. How did you sleep last night\? -> understood: Slept okay\./);
  assert.match(text, /2\. How are you feeling today\? \(current\)/);
  assert.match(text, /Baba: okay/);
  assert.match(text, /just said \(speech-to-text best guess\): "not so good"/);
  assert.match(text, /up to 2 more follow-up/);
});
