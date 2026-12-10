import assert from "node:assert/strict";
import { test } from "node:test";
import { renderEmail } from "../src/email.ts";

const base = {
  subject: "Mum checked in, sounding good",
  heading: "Mum checked in, sounding good",
  blocks: [{ kind: "text" as const, text: "She slept well." }],
  reason: "You're getting this because you have a CheckIn Call account.",
};

test("branded header, body and footer", () => {
  const { html } = renderEmail(base, "https://checkin.dankore.com");
  assert.match(html, /https:\/\/checkin\.dankore\.com\/icons\/icon-192\.png/);
  assert.match(html, /Made by Dankore Software in Cedar Rapids, Iowa\./);
  assert.match(html, /https:\/\/www\.dankoresoft\.com/);
  assert.match(html, /She slept well\./);
  assert.match(html, /call 911 now/);
});

test("user text is escaped everywhere", () => {
  const evil = `<script>alert(1)</script>"'&`;
  const { html } = renderEmail(
    {
      ...base,
      subject: evil,
      heading: evil,
      eyebrow: evil,
      preview: evil,
      reason: evil,
      blocks: [
        { kind: "text", text: evil },
        { kind: "facts", items: [{ label: evil, value: evil }] },
        { kind: "answer", question: evil, answer: evil },
      ],
      action: { label: evil, url: `https://x.test/"><script>` },
    },
    "https://checkin.dankore.com",
  );
  assert.doesNotMatch(html, /<script>/);
  assert.doesNotMatch(html, /"><script/);
});

test("local emergency number and plain text version", () => {
  const { html, text } = renderEmail(
    {
      ...base,
      emergency: "112",
      blocks: [{ kind: "answer", question: "How did you sleep?", answer: null }],
      action: { label: "Open", url: "https://checkin.dankore.com/app" },
    },
    "",
  );
  assert.match(html, /call 112 now/);
  assert.match(text, /How did you sleep\?\n {2}No answer/);
  assert.match(text, /Open: https:\/\/checkin\.dankore\.com\/app/);
  assert.match(text, /made by Dankore Software/);
  assert.doesNotMatch(text, /\n\n\n/);
});
