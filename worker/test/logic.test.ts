import assert from "node:assert/strict";
import { test } from "node:test";
import { nextCallAt } from "../../src/lib/schedule.ts";
import { tidyAck } from "../src/ack.ts";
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

test("spoken replies stay short and never ask a question", () => {
  assert.equal(tidyAck('"Glad you slept well." How about breakfast?'), "Glad you slept well.");
  assert.equal(tidyAck("Sounds like a busy day. Good luck on Friday! Anything else?"), "Sounds like a busy day. Good luck on Friday!");
  assert.equal(tidyAck("Is that right?"), "");
  assert.ok(tidyAck("word ".repeat(40)).split(" ").length <= 19);
});
