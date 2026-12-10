import assert from "node:assert/strict";
import { test } from "node:test";
import { plain, segments } from "../src/texts.ts";

test("segments follow carrier billing", () => {
  assert.equal(segments("a".repeat(160)), 1);
  assert.equal(segments("a".repeat(161)), 2);
  assert.equal(segments("a".repeat(306)), 2);
  assert.equal(segments("{".repeat(81)), 2);
  assert.equal(segments("Ƙ".repeat(70)), 1);
  assert.equal(segments("Ƙ".repeat(71)), 2);
});

test("plain keeps texts in the GSM alphabet", () => {
  const body = plain("Mama’s check-in — “good”…");
  assert.equal(body, `Mama's check-in, "good"...`);
  assert.equal(segments(body), 1);
});
