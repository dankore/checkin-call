// The one CheckIn Call email layout: branded header, body blocks, branded footer.
// Table-based with inline styles, because Gmail and Outlook ignore most CSS.

export type Tone = "normal" | "urgent";

export type Block =
  | { kind: "text"; text: string }
  /** Small labelled values in a row, e.g. Mood: good. */
  | { kind: "facts"; items: { label: string; value: string }[] }
  /** One question and what they said. */
  | { kind: "answer"; question: string; answer: string | null };

export type Email = {
  subject: string;
  /** Hidden inbox preview line. */
  preview?: string;
  tone?: Tone;
  /** Short label above the heading, e.g. "Check-in summary". */
  eyebrow?: string;
  heading: string;
  blocks: Block[];
  action?: { label: string; url: string };
  /** Why this address got the email, shown in the footer. */
  reason: string;
  /** The local emergency number for the person being checked on, e.g. "911". */
  emergency?: string;
};

const C = {
  paper: "#f3f4f3",
  card: "#ffffff",
  rule: "#dae0e8",
  ink: "#1e1b19",
  ink2: "#363f49",
  muted: "#505c69",
  silver: "#dae0e8",
  silverLight: "#f5f8fb",
  gold: "#df9c47",
  goldText: "#774e16",
  soil: "#9a7048",
  laterite: "#8a3e22",
  urgent: "#a8322a",
  urgentSoft: "#fbeceb",
};

const SERIF = "'EB Garamond',Georgia,'Times New Roman',serif";
const SANS = "Onest,'Helvetica Neue',Arial,sans-serif";

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function block(b: Block): string {
  if (b.kind === "text") {
    return `<p style="margin:0 0 14px;font:16px/1.6 ${SANS};color:${C.ink2}">${escapeHtml(b.text)}</p>`;
  }
  if (b.kind === "facts") {
    const cells = b.items
      .map(
        (f) =>
          `<td style="padding:10px 14px;background:${C.silverLight};border:1px solid ${C.rule};border-radius:12px">` +
          `<div style="font:600 11px/1.2 ${SANS};letter-spacing:.06em;text-transform:uppercase;color:${C.muted}">${escapeHtml(f.label)}</div>` +
          `<div style="margin-top:4px;font:600 16px/1.3 ${SANS};color:${C.ink}">${escapeHtml(f.value)}</div></td>`,
      )
      .join(`<td style="width:8px"></td>`);
    return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 18px;border-collapse:separate"><tr>${cells}</tr></table>`;
  }
  return (
    `<div style="margin:0 0 12px;padding:12px 16px;border-left:3px solid ${C.soil};background:${C.silverLight};border-radius:0 12px 12px 0">` +
    `<div style="font:600 14px/1.4 ${SANS};color:${C.muted}">${escapeHtml(b.question)}</div>` +
    `<div style="margin-top:4px;font:16px/1.55 ${SANS};color:${b.answer ? C.ink : C.muted}">${
      b.answer ? `“${escapeHtml(b.answer)}”` : "No answer"
    }</div></div>`
  );
}

function blockText(b: Block): string {
  if (b.kind === "text") return b.text;
  if (b.kind === "facts") return b.items.map((f) => `${f.label}: ${f.value}`).join("  |  ");
  return `${b.question}\n  ${b.answer ? `"${b.answer}"` : "No answer"}`;
}

/** Renders the email as HTML and plain text. */
export function renderEmail(e: Email, appUrl: string) {
  const site = appUrl || "https://checkin.dankore.com";
  const urgent = e.tone === "urgent";
  const emergency = e.emergency ?? "911";
  const accent = urgent ? C.urgent : C.soil;
  const button = e.action
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:22px 0 4px"><tr><td style="border-radius:999px;background:${
        urgent ? C.urgent : C.silver
      };border-bottom:3px solid ${urgent ? "#6e1f19" : C.soil}">` +
      `<a href="${escapeHtml(e.action.url)}" style="display:inline-block;padding:12px 24px;font:600 15px/1 ${SANS};color:${
        urgent ? "#ffffff" : C.ink
      };text-decoration:none;border-radius:999px">${escapeHtml(e.action.label)}</a></td></tr></table>`
    : "";
  const eyebrow = e.eyebrow
    ? `<p style="margin:0 0 8px;font:700 12px/1.2 ${SANS};letter-spacing:.08em;text-transform:uppercase;color:${
        urgent ? C.urgent : C.goldText
      }">${escapeHtml(e.eyebrow)}</p>`
    : "";

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only">
<title>${escapeHtml(e.subject)}</title></head>
<body style="margin:0;padding:0;background:${C.paper};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(e.preview ?? e.heading)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.paper}"><tr><td align="center" style="padding:28px 14px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px">

<tr><td style="padding:0 6px 18px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="vertical-align:middle"><img src="${site}/icons/icon-192.png" width="40" height="40" alt="" style="display:block;border-radius:10px;border:1px solid ${C.rule}"></td>
<td style="vertical-align:middle;padding-left:12px;font:500 24px/1 ${SERIF};color:${C.ink}">CheckIn Call</td>
</tr></table>
</td></tr>

<tr><td style="background:${C.card};border:1px solid ${C.rule};border-top:4px solid ${accent};border-bottom:3px solid ${C.soil};border-radius:18px;padding:28px 26px">
${eyebrow}<h1 style="margin:0 0 16px;font:500 28px/1.2 ${SERIF};color:${C.ink}">${escapeHtml(e.heading)}</h1>
${e.blocks.map(block).join("\n")}
${button}
</td></tr>

<tr><td style="padding:16px 8px 0;font:13px/1.5 ${SANS};color:${C.muted}">
CheckIn Call is not an emergency service. If someone may be in danger, call ${escapeHtml(emergency)} now.
</td></tr>

<tr><td style="padding-top:18px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.laterite};border-top:3px solid ${C.soil};border-radius:18px">
<tr><td style="padding:22px 24px;font:13px/1.6 ${SANS};color:${C.silverLight}">
<div style="font:500 20px/1.2 ${SERIF};color:#ffffff">CheckIn Call</div>
<div style="margin:2px 0 12px;opacity:.85">Made by Dankore Software in Cedar Rapids, Iowa.</div>
<div style="margin:0 0 12px">
<a href="${site}/app" style="color:#ffffff;font-weight:600;text-decoration:underline">Open the app</a>&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="${site}/privacy" style="color:#ffffff;font-weight:600;text-decoration:underline">Privacy</a>&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="${site}/terms" style="color:#ffffff;font-weight:600;text-decoration:underline">Terms</a>&nbsp;&nbsp;·&nbsp;&nbsp;
<a href="https://www.dankoresoft.com" style="color:#ffffff;font-weight:600;text-decoration:underline">dankoresoft.com</a>
</div>
<div style="opacity:.8">${escapeHtml(e.reason)}</div>
</td></tr></table>
</td></tr>

</table>
</td></tr></table>
</body></html>`;

  const text = [
    "CheckIn Call",
    "",
    e.eyebrow ? e.eyebrow.toUpperCase() : "",
    e.heading,
    "",
    ...e.blocks.map(blockText),
    e.action ? `\n${e.action.label}: ${e.action.url}` : "",
    "",
    `CheckIn Call is not an emergency service. If someone may be in danger, call ${emergency} now.`,
    "",
    "--",
    "CheckIn Call, made by Dankore Software in Cedar Rapids, Iowa.",
    e.reason,
    `Privacy: ${site}/privacy  Terms: ${site}/terms`,
  ]
    .filter((l, i, all) => l !== "" || all[i - 1] !== "")
    .join("\n");

  return { html, text };
}
