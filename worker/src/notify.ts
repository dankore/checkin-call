import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import { countryForPhone } from "../../src/lib/countries.ts";
import type { Alert, Call, Person } from "../../src/lib/types.ts";
import { db } from "./db.ts";
import { type Block, type Email, renderEmail } from "./email.ts";
import { env } from "./env.ts";
import { textOwner } from "./texts.ts";

const ses = new SESv2Client({});

const MOOD = ["", "low", "down", "okay", "good", "great"];
const ENERGY = ["", "very low", "low", "okay", "good", "high"];
const CONCERN = { none: "All fine", watch: "Worth a call", urgent: "Urgent" } as const;

async function send(to: string[], email: Email) {
  const { html, text } = renderEmail(email, env.appUrl);
  const unsubscribe = `mailto:checkin@dankore.com?subject=${encodeURIComponent("Stop CheckIn Call emails")}`;
  await ses.send(
    new SendEmailCommand({
      FromEmailAddress: env.mailFrom,
      Destination: { ToAddresses: to },
      Content: {
        Simple: {
          Subject: { Data: email.subject },
          Body: { Html: { Data: html }, Text: { Data: text } },
          Headers: [{ Name: "List-Unsubscribe", Value: `<${unsubscribe}>` }],
        },
      },
    }),
  );
}

function personLink(person: Person) {
  return env.appUrl ? `${env.appUrl}/app/p/${person.id}` : "";
}

function alertReason(person: Person) {
  return (
    `You're getting this because this address is on the alert list for ${person.name}'s check-ins. ` +
    `The account holder can change who gets alerts in CheckIn Call.`
  );
}

const emergencyFor = (person: Person) => countryForPhone(person.phone).emergency.number;

/** Saves an alert for the owner's dashboard and emails it. */
export async function raiseAlert(
  person: Person,
  call: Call | null,
  level: Alert["level"],
  title: string,
  body: string,
  to: string[] = person.alert_emails,
) {
  const { data, error } = await db()
    .from("alerts")
    .insert({ owner_id: person.owner_id, person_id: person.id, call_id: call?.id ?? null, level, title, body })
    .select()
    .single();
  if (error) throw new Error(`raiseAlert: ${error.message}`);
  const urgent = level === "urgent";
  const danger = urgent ? ` If they may be in danger, call ${emergencyFor(person)}.` : "";
  await textOwner(person, "alert", `${title}.${danger} ${personLink(person)}`.trim());
  if (!to.length) return;
  const ownerOnly = to !== person.alert_emails;
  const link = personLink(person);
  try {
    await send(to, {
      subject: title,
      tone: urgent ? "urgent" : "normal",
      eyebrow: urgent ? "Urgent" : level === "watch" ? "Heads up" : "Update",
      heading: title,
      blocks: [{ kind: "text", text: body }],
      action: link ? { label: urgent ? "See what happened" : "Open in CheckIn Call", url: link } : undefined,
      reason: ownerOnly ? "You're getting this because you have a CheckIn Call account." : alertReason(person),
      emergency: emergencyFor(person),
    });
    await db().from("alerts").update({ emailed_at: new Date().toISOString() }).eq("id", (data as Alert).id);
  } catch (e) {
    console.error("alert email failed", e);
  }
}

/** The summary email sent after every completed call. */
export async function sendSummary(person: Person, call: Call) {
  const urgent = call.concern === "urgent";
  const subject = urgent
    ? `Urgent: ${person.name} may need you now`
    : call.concern === "watch"
      ? `${person.name} checked in. Worth a call.`
      : `${person.name} checked in${call.mood ? `, sounding ${MOOD[call.mood]}` : ""}`;

  const facts: { label: string; value: string }[] = [];
  if (call.mood) facts.push({ label: "Mood", value: MOOD[call.mood] });
  if (call.energy) facts.push({ label: "Energy", value: ENERGY[call.energy] });
  if (call.concern) facts.push({ label: "Overall", value: CONCERN[call.concern] });

  const blocks: Block[] = [];
  if (facts.length) blocks.push({ kind: "facts", items: facts });
  if (call.summary) blocks.push({ kind: "text", text: call.summary });
  if (call.change_note) blocks.push({ kind: "text", text: `Compared with recent calls: ${call.change_note}` });
  if (call.flags.length) blocks.push({ kind: "text", text: `Worth knowing: ${call.flags.join(", ")}.` });
  for (const a of call.answers) blocks.push({ kind: "answer", question: a.question, answer: a.meaning || a.transcript || null });

  const link = personLink(person);
  await send(person.alert_emails, {
    subject,
    preview: call.summary ?? subject,
    tone: urgent ? "urgent" : "normal",
    eyebrow: urgent ? "Urgent check-in" : "Check-in summary",
    heading: subject,
    blocks,
    action: link ? { label: urgent ? "See the full call" : "See all their check-ins", url: link } : undefined,
    reason: alertReason(person),
    emergency: emergencyFor(person),
  });
  if (!urgent) await textOwner(person, "summary", `${subject}. ${link}`.trim());
}
