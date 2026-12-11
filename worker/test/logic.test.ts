import assert from "node:assert/strict";
import { test } from "node:test";
import { nextCallAt } from "../../src/lib/schedule.ts";
import { normalizePhone } from "../../src/lib/phone.ts";
import { statementOnly } from "../src/brain.ts";
import { closing, hearings } from "../src/voice.ts";
import { safetyFlags } from "../src/safety.ts";

test("next call lands on the right weekday and local time across DST", () => {
  // Wed Dec 9 2026, 8:00 AM Central (14:00 UTC); Mon/Wed/Fri at 7 PM Central.
  const at = nextCallAt([1, 3, 5], "19:00", "America/Chicago", new Date("2026-12-09T14:00:00Z"));
  assert.equal(at?.toISOString(), "2026-12-10T01:00:00.000Z");
  // After 7 PM Wednesday, the next is Friday.
  const fri = nextCallAt([1, 3, 5], "19:00", "America/Chicago", new Date("2026-12-10T02:00:00Z"));
  assert.equal(fri?.toISOString(), "2026-12-12T01:00:00.000Z");
  // Daily 9:30 AM Eastern across the March 8 2026 DST change.
  const dst = nextCallAt([0, 1, 2, 3, 4, 5, 6], "09:30", "America/New_York", new Date("2026-03-08T05:00:00Z"));
  assert.equal(dst?.toISOString(), "2026-03-08T13:30:00.000Z");
});

test("safety words are caught and ordinary talk is not", () => {
  assert.deepEqual(safetyFlags("I fell in the kitchen and I can't get up"), ["Fell"]);
  assert.ok(safetyFlags("sometimes I just want to end it").includes("Self-harm words"));
  assert.ok(safetyFlags("my chest pain is back").includes("Chest pain"));
  assert.deepEqual(safetyFlags("Classes are fine, midterm Friday, eating okay."), []);
  assert.deepEqual(safetyFlags("I fell asleep early"), []);
});

test("a reply before the next agenda question never asks its own question", () => {
  assert.equal(statementOnly("Glad you slept well. How about breakfast?"), "Glad you slept well.");
  assert.equal(statementOnly("Sounds like a busy day. Good luck on Friday! Anything else?"), "Sounds like a busy day. Good luck on Friday!");
  assert.equal(statementOnly("Is that right?"), "");
});

test("phone numbers per country", () => {
  assert.equal(normalizePhone("(319) 555-0142"), "+13195550142");
  assert.equal(normalizePhone("1 319 555 0142"), "+13195550142");
  assert.equal(normalizePhone("0803 123 4567", "NG"), "+2348031234567");
  assert.equal(normalizePhone("+234 803 123 4567"), "+2348031234567");
  assert.equal(normalizePhone("07700 900123", "GB"), "+447700900123");
  assert.equal(normalizePhone("0803 123 4567", "US"), null);
  assert.equal(normalizePhone("+33 6 12 34 56 78"), null);
});

test("Lex hearings: best guess first, no blanks or repeats, at most three", () => {
  assert.deepEqual(
    hearings({
      inputTranscript: "i am feeling great",
      transcriptions: [
        { transcription: "i am feeling great" },
        { transcription: "i am not  feeling great" },
        { transcription: "" },
        { transcription: "i'm not feeling great" },
        { transcription: "a fourth one" },
      ],
    }),
    ["i am feeling great", "i am not feeling great", "i'm not feeling great"],
  );
  assert.deepEqual(hearings({}), []);
});

test("the goodbye names the local emergency number", () => {
  const person = (phone: string) => ({ phone, from_name: "Fatima" }) as Parameters<typeof closing>[0];
  assert.match(closing(person("+13195550142")), /nine one one, or nine eight eight/);
  assert.match(closing(person("+2348031234567")), /call one one two\./);
  assert.match(closing(person("+447700900123")), /nine nine nine, or one one six/);
});
