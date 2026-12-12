"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { CallBadge, ConsentBadge } from "@/components/Badges";
import { useShell } from "@/components/AppShell";
import { MoodChart } from "@/components/MoodChart";
import { track } from "@/lib/analytics";
import { backend, friendlyError } from "@/lib/backend";
import { LIVE_STATUSES, MOOD_TEXT, stamp, when } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { describeDays, describeTime, nextCallAt } from "@/lib/schedule";
import type { Call, Person } from "@/lib/types";

export default function PersonPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { credits, refreshCredits } = useShell();
  const [person, setPerson] = useState<Person | null | undefined>(undefined);
  const [calls, setCalls] = useState<Call[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = backend();
    const [p, c] = await Promise.all([
      db.from("people").select("*").eq("id", id).maybeSingle(),
      db.from("calls").select("*").eq("person_id", id).order("created_at", { ascending: false }).limit(50),
    ]);
    setPerson((p.data as Person) ?? null);
    setCalls((c.data as Call[]) ?? []);
    refreshCredits();
  }, [id, refreshCredits]);

  const live = calls.some((c) => LIVE_STATUSES.includes(c.status));

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, live ? 4_000 : 20_000);
    return () => clearInterval(timer);
  }, [load, live]);

  if (person === undefined) return <p className="text-muted">Loading…</p>;
  if (person === null) {
    return (
      <div className="card p-8 text-center">
        <p>This check-in doesn’t exist, or it isn’t yours.</p>
        <Link href="/app" className="btn-ghost mt-4">
          Back to your check-ins
        </Link>
      </div>
    );
  }

  async function callNow() {
    setBusy(true);
    setMessage("");
    const { error } = await backend()
      .from("calls")
      .insert({ person_id: person!.id, status: "queued", reason: "manual" });
    setBusy(false);
    if (error) return setMessage(friendlyError(error));
    track("Call now", { template: person!.template, first: person!.consent_status !== "granted" });
    setMessage("Calling within a minute. Keep this page open to watch it happen.");
    load();
  }

  async function toggleActive() {
    setBusy(true);
    const { error } = await backend().from("people").update({ active: !person!.active }).eq("id", person!.id);
    setBusy(false);
    if (error) return setMessage(friendlyError(error));
    track(person!.active ? "Check-in paused" : "Check-in resumed");
    load();
  }

  async function remove() {
    if (!confirm(`Delete ${person!.name}'s check-in and all of their call history? This can't be undone.`)) return;
    setBusy(true);
    const { error } = await backend().from("people").delete().eq("id", person!.id);
    setBusy(false);
    if (error) return setMessage(friendlyError(error));
    track("Check-in deleted", { calls: calls.length });
    router.replace("/app");
  }

  const next =
    person.next_call_at ?? nextCallAt(person.days, person.call_time.slice(0, 5), person.timezone)?.toISOString();
  const declined = person.consent_status === "declined";
  const broke = credits !== null && !credits.can_call;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/app" className="btn-quiet text-muted">
          ← All check-ins
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-4xl font-medium tracking-[-0.012em]">{person.name}</h1>
            <p className="mt-1 text-muted">
              {formatPhone(person.phone)} · {describeDays(person.days)} at {describeTime(person.call_time.slice(0, 5))}
              {" · "}
              {!person.active ? "Paused" : declined ? "Calls stopped" : next ? `next call ${when(next)}` : ""}
            </p>
            <div className="mt-2">
              <ConsentBadge person={person} />
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button onClick={callNow} className="btn-primary" disabled={busy || live || declined || broke}>
              {live ? "Call in progress…" : "Call now"}
            </button>
            <Link href={`/app/p/${person.id}/edit`} className="btn-ghost">
              Edit
            </Link>
            <button onClick={toggleActive} className="btn-ghost" disabled={busy}>
              {person.active ? "Pause" : "Resume"}
            </button>
            <button onClick={remove} className="btn-danger" disabled={busy}>
              Delete
            </button>
          </div>
        </div>
        {message && <p className="mt-3 rounded-xl bg-ok-soft px-4 py-3 text-sm text-ok">{message}</p>}
        {broke && !declined && (
          <p className="mt-3 rounded-xl bg-warm-soft px-4 py-3 text-sm">
            Calls to {person.name} are paused because your trial or plan has no answered calls left. The schedule is
            kept.{" "}
            <Link href="/app/settings/billing" className="font-semibold underline">
              See plans
            </Link>
          </p>
        )}
        {declined && (
          <p className="mt-3 rounded-xl bg-urgent-soft px-4 py-3 text-sm text-urgent">
            {person.name} pressed 2 to decline check-in calls, so we won’t call again. If they change their mind,
            change the phone number or delete and re-add them to ask again.
          </p>
        )}
      </div>

      <section className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
        <div className="card p-5">
          <h2 className="font-semibold">Mood over time</h2>
          <div className="mt-3">
            <MoodChart calls={calls} />
          </div>
        </div>
        <div className="card p-5">
          <h2 className="font-semibold">What we ask</h2>
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-[15px]">
            {person.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ol>
          <p className="mt-3 text-xs text-muted">Calls come from “{person.from_name}”.</p>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="font-display text-3xl font-medium">Calls</h2>
        {calls.length === 0 && (
          <p className="card p-6 text-muted">
            No calls yet. Press <strong>Call now</strong> to hear what {person.name} will hear.
          </p>
        )}
        {calls.map((call) => (
          <CallCard key={call.id} call={call} />
        ))}
      </section>
    </div>
  );
}

function CallCard({ call }: { call: Call }) {
  return (
    <article className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted">
          {stamp(call.started_at ?? call.created_at)}
          {call.reason === "manual" ? " · Call now" : call.reason === "retry" ? ` · Retry ${call.attempt - 1}` : ""}
        </p>
        <CallBadge call={call} />
      </div>
      {call.summary && <p className="mt-3 text-[15px] leading-relaxed">{call.summary}</p>}
      {(call.mood || call.change_note) && (
        <p className="mt-2 text-sm text-muted">
          {call.mood ? `Mood ${MOOD_TEXT[call.mood].toLowerCase()} (${call.mood}/5)` : ""}
          {call.energy ? ` · energy ${call.energy}/5` : ""}
          {call.change_note ? ` · ${call.change_note}` : ""}
        </p>
      )}
      {call.flags.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {call.flags.map((f) => (
            <li key={f} className="rounded-full bg-warm-soft px-2.5 py-1 text-xs font-semibold text-gold-text">
              {f}
            </li>
          ))}
        </ul>
      )}
      {call.answers.some((a) => a.transcript) && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold text-ink underline decoration-silver decoration-2 underline-offset-4">What they said</summary>
          <dl className="mt-3 space-y-3">
            {call.answers.map((a, i) => (
              <div key={i}>
                <dt className="text-sm font-semibold">{a.question}</dt>
                <dd className="mt-0.5 text-[15px] text-ink/85">
                  {a.meaning || a.transcript || <em className="text-muted">No answer</em>}
                </dd>
                {a.meaning && a.transcript && (
                  <dd className="mt-0.5 text-xs text-muted">Heard: “{a.transcript}”</dd>
                )}
              </div>
            ))}
          </dl>
        </details>
      )}
      {(call.turns ?? []).length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-semibold text-ink underline decoration-silver decoration-2 underline-offset-4">The conversation</summary>
          <ol className="mt-3 space-y-2">
            {call.turns.map((t, i) => (
              <li key={i} className={t.who === "person" ? "pl-6" : ""}>
                <span className="text-xs font-semibold text-muted">{t.who === "person" ? "They said" : "CheckIn Call"}</span>
                <p className="text-[15px] text-ink/85">{t.text}</p>
              </li>
            ))}
          </ol>
        </details>
      )}
      {call.status === "failed" && call.error && <p className="mt-2 text-sm text-urgent">{call.error}</p>}
    </article>
  );
}
