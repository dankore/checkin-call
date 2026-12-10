// Writes sample emails to a folder so the layout can be checked in a browser:
// npx tsx scripts/preview-emails.ts /tmp/checkin-emails
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { type Email, renderEmail } from "../src/email.ts";

const out = process.argv[2] ?? "/tmp/checkin-emails";
const site = "https://checkin.dankore.com";
const reason =
  "You're getting this because this address is on the alert list for Mama's check-ins. " +
  "The account holder can change who gets alerts in CheckIn Call.";

const samples: Record<string, Email> = {
  summary: {
    subject: "Mama checked in, sounding good",
    preview: "She slept well and has a doctor's visit Thursday.",
    eyebrow: "Check-in summary",
    heading: "Mama checked in, sounding good",
    blocks: [
      {
        kind: "facts",
        items: [
          { label: "Mood", value: "good" },
          { label: "Energy", value: "okay" },
          { label: "Overall", value: "All fine" },
        ],
      },
      { kind: "text", text: "She slept well, took her blood pressure pills, and has a doctor's visit on Thursday." },
      { kind: "text", text: "Compared with recent calls: a little more cheerful than last week." },
      { kind: "answer", question: "How did you sleep?", answer: "Very well, thank God. Seven hours." },
      { kind: "answer", question: "Did you take your medicine?", answer: "Yes, after breakfast." },
      { kind: "answer", question: "Anything you need this week?", answer: null },
    ],
    action: { label: "See all their check-ins", url: `${site}/app` },
    reason,
    emergency: "112",
  },
  urgent: {
    subject: "Urgent: Mama may need you now",
    tone: "urgent",
    eyebrow: "Urgent check-in",
    heading: "Urgent: Mama may need you now",
    blocks: [
      { kind: "facts", items: [{ label: "Overall", value: "Urgent" }] },
      { kind: "text", text: "She said she fell in the kitchen this morning and her hip hurts when she stands." },
      { kind: "answer", question: "How are you feeling today?", answer: "Not good. I fell this morning." },
    ],
    action: { label: "See the full call", url: `${site}/app` },
    reason,
    emergency: "112",
  },
  missed: {
    subject: "Mama didn't answer today's check-in",
    eyebrow: "Heads up",
    heading: "Mama didn't answer today's check-in",
    blocks: [{ kind: "text", text: "We called at 8:00 AM and tried again twice. Missed calls are free." }],
    action: { label: "Open in CheckIn Call", url: `${site}/app` },
    reason,
  },
};

mkdirSync(out, { recursive: true });
for (const [name, email] of Object.entries(samples)) {
  const { html, text } = renderEmail(email, site);
  writeFileSync(join(out, `${name}.html`), html);
  writeFileSync(join(out, `${name}.txt`), text);
}
console.log(`wrote ${Object.keys(samples).length} samples to ${out}`);
