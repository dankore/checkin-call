"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CallBadge, ConsentBadge } from "@/components/Badges";
import { backend } from "@/lib/backend";
import { useShell } from "@/components/AppShell";
import { creditsText, stamp, when } from "@/lib/format";
import { describeDays, describeTime, nextCallAt } from "@/lib/schedule";
import type { Alert, Call, Person } from "@/lib/types";

export default function Dashboard() {
  const { credits } = useShell();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [calls, setCalls] = useState<Call[]>([]);
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const db = backend();
    const [p, c, a] = await Promise.all([
      db.from("people").select("*").order("created_at"),
      db.from("calls").select("*").order("created_at", { ascending: false }).limit(200),
      db.from("alerts").select("*").is("read_at", null).order("created_at", { ascending: false }).limit(20),
    ]);
    if (p.error || c.error || a.error) {
      setError("Couldn't load your check-ins. Refresh to try again.");
      return;
    }
    setPeople(p.data as Person[]);
    setCalls(c.data as Call[]);
    setAlerts(a.data as Alert[]);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 15_000);
    return () => clearInterval(timer);
  }, [load]);

  async function dismiss(id: string) {
    setAlerts((list) => list.filter((a) => a.id !== id));
    await backend().from("alerts").update({ read_at: new Date().toISOString() }).eq("id", id);
  }

  if (error) return <p className="text-urgent">{error}</p>;
  if (!people) return <p className="text-muted">Loading…</p>;

  const nameOf = (id: string) => people.find((p) => p.id === id)?.name ?? "Someone";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl font-medium tracking-[-0.012em]">Your check-ins</h1>
          <p className="mt-1 text-muted">Everyone you call, how they sounded, and what’s next.</p>
        </div>
        {people.length < 100 && (
          <div className="hidden md:block">
            <Link href="/app/new" className="btn-primary">
              + Add someone
            </Link>
          </div>
        )}
      </div>

      {credits && people.length > 0 && (!credits.can_call || credits.balance <= 1) && (
        <div
          className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
            !credits.can_call ? "border-urgent/30 bg-urgent-soft" : "border-warm/40 bg-warm-soft"
          }`}
        >
          <div>
            <p className="font-semibold">
              {!credits.can_call ? "Calls are paused" : "Your plan is running low"}
            </p>
            <p className="mt-1 text-sm text-ink/80">
              {!credits.can_call
                ? "Scheduled calls won’t go out until you pick a plan. Schedules are kept."
                : `${creditsText(credits.balance)} left this period. Upgrade so check-ins keep going.`}
            </p>
          </div>
          <Link href="/app/settings/billing" className="btn-primary px-4 py-2 text-sm">
            See plans
          </Link>
        </div>
      )}

      {alerts.length > 0 && (
        <section className="space-y-3" aria-label="Alerts">
          {alerts.map((a) => (
            <div
              key={a.id}
              className={`flex items-start justify-between gap-4 rounded-2xl border p-4 ${
                a.level === "urgent" ? "border-urgent/30 bg-urgent-soft" : "border-warm/40 bg-warm-soft"
              }`}
            >
              <div>
                <p className="font-semibold">
                  {a.level === "urgent" ? "Urgent: " : ""}
                  {a.title}
                </p>
                {a.body && <p className="mt-1 text-sm text-ink/80">{a.body}</p>}
                <p className="mt-1 text-xs text-muted">
                  {nameOf(a.person_id)} · {stamp(a.created_at)}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                <Link href={`/app/p/${a.person_id}`} className="btn-ghost px-3 py-1.5 text-xs">
                  Open
                </Link>
                <button onClick={() => dismiss(a.id)} className="btn-ghost px-3 py-1.5 text-xs">
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {people.length === 0 ? (
        <div className="card flex flex-col items-center px-6 py-16 text-center">
          <h2 className="font-display text-3xl font-medium">Who would you like to hear from?</h2>
          <p className="mt-2 max-w-md text-muted">
            Add a son at college, a parent who lives alone, or a friend home after surgery. It takes two minutes.
          </p>
          <Link href="/app/new" className="btn-primary mt-6 px-6 py-3">
            Set up your first check-in
          </Link>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {people.map((person) => {
            const last = calls.find((c) => c.person_id === person.id);
            const next =
              person.next_call_at ??
              nextCallAt(person.days, person.call_time.slice(0, 5), person.timezone)?.toISOString();
            return (
              <Link
                key={person.id}
                href={`/app/p/${person.id}`}
                className="card block p-6 transition duration-150 hover:-translate-y-0.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-xl font-semibold">{person.name}</h2>
                    <p className="text-sm text-muted">
                      {describeDays(person.days)} at {describeTime(person.call_time.slice(0, 5))}
                    </p>
                  </div>
                  {last ? <CallBadge call={last} /> : <ConsentBadge person={person} />}
                </div>
                <p className="mt-4 line-clamp-2 min-h-10 text-[15px] text-ink/85">
                  {last?.summary ?? (last ? "" : "No calls yet. Open to place a test call now.")}
                </p>
                <div className="mt-4 flex justify-between text-xs text-muted">
                  <span>{last ? `Last call ${when(last.created_at)}` : ""}</span>
                  <span>
                    {!person.active
                      ? "Paused"
                      : person.consent_status === "declined"
                        ? "Calls stopped"
                        : next
                          ? `Next call ${when(next)}`
                          : ""}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
