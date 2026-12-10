import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import type { Alert, Call, Person } from "../../src/lib/types.ts";
import { db } from "./db.ts";
import { env } from "./env.ts";

const ses = new SESv2Client({});

const MOOD = ["", "low", "down", "okay", "good", "great"];

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

async function send(to: string[], subject: string, lines: string[], link: string, tone: "normal" | "urgent") {
  const color = tone === "urgent" ? "#b4401a" : "#1f6f54";
  const html = `<!doctype html><html><body style="margin:0;background:#fbf7f0;font-family:Inter,Arial,sans-serif;color:#1d2621">
<div style="max-width:560px;margin:0 auto;padding:28px 20px">
<p style="margin:0 0 16px;font-weight:700;color:${color}">CheckIn Call</p>
<div style="background:#fff;border:1px solid #e7e0d3;border-radius:16px;padding:22px">
<h1 style="margin:0 0 12px;font-size:20px;line-height:1.3">${escapeHtml(subject)}</h1>
${lines.map((l) => `<p style="margin:0 0 10px;font-size:15px;line-height:1.55">${escapeHtml(l)}</p>`).join("")}
${link ? `<p style="margin:18px 0 0"><a href="${link}" style="display:inline-block;background:${color};color:#fff;text-decoration:none;padding:10px 18px;border-radius:999px;font-weight:600">Open in CheckIn Call</a></p>` : ""}
</div>
<p style="margin:16px 0 0;font-size:12px;color:#5d6a62">CheckIn Call is not an emergency service. If someone is in danger, call 911.</p>
</div></body></html>`;
  const text = [subject, "", ...lines, "", link].join("\n");
  await ses.send(
    new SendEmailCommand({
      FromEmailAddress: env.mailFrom,
      Destination: { ToAddresses: to },
      Content: {
        Simple: {
          Subject: { Data: subject },
          Body: { Html: { Data: html }, Text: { Data: text } },
        },
      },
    }),
  );
}

function personLink(person: Person) {
  return env.appUrl ? `${env.appUrl}/app/p/${person.id}` : "";
}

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
  if (!to.length) return;
  try {
    await send(to, title, [body], personLink(person), level === "urgent" ? "urgent" : "normal");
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
  const lines = [call.summary ?? ""];
  if (call.change_note) lines.push(`Compared with recent calls: ${call.change_note}`);
  if (call.flags.length) lines.push(`Notes: ${call.flags.join(", ")}`);
  for (const a of call.answers) lines.push(`“${a.question}” ${a.transcript ? `“${a.transcript}”` : "(no answer)"}`);
  await send(person.alert_emails, subject, lines.filter(Boolean), personLink(person), urgent ? "urgent" : "normal");
}
