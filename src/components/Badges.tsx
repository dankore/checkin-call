import { LIVE_STATUSES, MOOD_TEXT, STATUS_TEXT } from "@/lib/format";
import type { Call, Person } from "@/lib/types";

const TONE = {
  good: "bg-brand-soft text-brand-dark",
  warn: "bg-warm-soft text-[#8a5a12]",
  bad: "bg-urgent-soft text-urgent",
  neutral: "bg-paper text-muted",
};

function Pill({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[tone]}`}>
      {children}
    </span>
  );
}

export function CallBadge({ call }: { call: Call }) {
  if (LIVE_STATUSES.includes(call.status)) {
    return (
      <Pill tone="warn">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-warm" />
        {STATUS_TEXT[call.status]}
      </Pill>
    );
  }
  if (call.status === "completed") {
    if (call.concern === "urgent") return <Pill tone="bad">Needs you now</Pill>;
    if (call.concern === "watch") return <Pill tone="warn">Worth a call</Pill>;
    return <Pill tone="good">{call.mood ? `Mood: ${MOOD_TEXT[call.mood]}` : "Checked in"}</Pill>;
  }
  const tone = call.status === "skipped" ? "neutral" : "bad";
  return <Pill tone={tone}>{STATUS_TEXT[call.status]}</Pill>;
}

export function ConsentBadge({ person }: { person: Person }) {
  if (person.consent_status === "granted") return <Pill tone="good">Agreed to calls</Pill>;
  if (person.consent_status === "declined") return <Pill tone="bad">Said no to calls</Pill>;
  return <Pill tone="neutral">Will be asked on first call</Pill>;
}
