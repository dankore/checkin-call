"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Avatar } from "@/components/AccountMenu";
import { AdminGate, AdminHeading } from "@/components/AdminGate";
import { CallBadge, ConsentBadge } from "@/components/Badges";
import { backend, friendlyError } from "@/lib/backend";
import { stamp, when } from "@/lib/format";
import { formatPhone } from "@/lib/phone";
import { describeDays, describeTime } from "@/lib/schedule";
import { template } from "@/lib/templates";
import type { Alert, Call, CreditEntry, Person } from "@/lib/types";

type Detail = {
  id: string;
  account: {
    email: string;
    name: string | null;
    image: string | null;
    email_verified: boolean;
    banned: boolean;
    created_at: string | null;
  } | null;
  admin: boolean;
  credits: number;
  ledger: (CreditEntry & { created_by: string | null })[];
  people: Person[];
  calls: (Call & { person_name: string })[];
  alerts: (Alert & { person_name: string })[];
};

async function fetchDetail(id: string) {
  const { data, error } = await backend().rpc("admin_account", { target: id });
  if (error) throw new Error(friendlyError(error));
  return data as Detail;
}

function length(call: Call) {
  if (!call.answered_at || !call.ended_at) return "";
  const secs = Math.round((new Date(call.ended_at).getTime() - new Date(call.answered_at).getTime()) / 1000);
  return `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}`;
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 px-5 py-3 text-sm">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 truncate text-right font-semibold">{children}</dd>
    </div>
  );
}

function AccountDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    fetchDetail(id).then(
      (d) => alive && setDetail(d),
      (e: Error) => alive && setError(e.message),
    );
    return () => {
      alive = false;
    };
  }, [id]);

  const back = (
    <Link href="/admin/accounts" className="btn-quiet text-sm">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="m15 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Accounts
    </Link>
  );

  if (error) {
    return (
      <div className="space-y-6">
        {back}
        <p role="alert" className="rounded-[var(--radius-control)] bg-urgent-soft px-4 py-3 text-sm text-urgent">
          {error}
        </p>
      </div>
    );
  }
  if (!detail) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading">
        <div className="h-10 w-72 animate-pulse rounded-xl bg-sunken" />
        <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-sunken" />
      </div>
    );
  }

  const { account, people, calls, alerts } = detail;
  const reload = () => fetchDetail(id).then(setDetail, (e: Error) => setError(e.message));
  const email = account?.email ?? "Not synced yet";
  const answered = calls.filter((c) => c.status === "completed").length;
  const missed = calls.filter((c) => c.status === "no_answer" || c.status === "failed").length;

  return (
    <div className="space-y-8">
      <AdminHeading title={account?.name || email} back={back} />

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-10">
          <section>
            <h2 className="font-display text-3xl font-medium">People they call</h2>
            {people.length === 0 ? (
              <p className="card mt-4 p-6 text-muted">This account hasn’t added anyone yet.</p>
            ) : (
              <div className="mt-4 grid gap-4 xl:grid-cols-2">
                {people.map((p) => (
                  <article key={p.id} className="card space-y-3 p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-semibold">{p.name}</h3>
                        <p className="text-sm text-muted tabular-nums">{formatPhone(p.phone)}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <ConsentBadge person={p} />
                        {!p.active && (
                          <span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold text-muted">Paused</span>
                        )}
                      </div>
                    </div>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                      <dt className="text-muted">Schedule</dt>
                      <dd>
                        {describeDays(p.days)} at {describeTime(p.call_time)}, {p.timezone}
                      </dd>
                      <dt className="text-muted">Next call</dt>
                      <dd>{p.active && p.next_call_at ? stamp(p.next_call_at) : "None planned"}</dd>
                      <dt className="text-muted">Kind</dt>
                      <dd>{template(p.template).label}</dd>
                      <dt className="text-muted">Calls from</dt>
                      <dd>{p.from_name}</dd>
                      <dt className="text-muted">Alerts to</dt>
                      <dd className="break-all">{p.alert_emails.join(", ")}</dd>
                    </dl>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section>
            <h2 className="font-display text-3xl font-medium">Calls</h2>
            <p className="mt-1 text-ink-2">The latest 100. Open a call to read the answers.</p>
            {calls.length === 0 ? (
              <p className="card mt-4 p-6 text-muted">No calls yet.</p>
            ) : (
              <ul className="card mt-4 divide-y divide-line">
                {calls.map((c) => (
                  <li key={c.id}>
                    <details className="group">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-5 py-4 hover:bg-sunken/60">
                        <span className="min-w-0">
                          <span className="block font-semibold">{c.person_name}</span>
                          <span className="block text-sm text-muted">
                            {stamp(c.created_at)}
                            {c.reason === "manual" ? ", call now" : c.reason === "retry" ? `, retry ${c.attempt}` : ""}
                            {length(c) && `, ${length(c)} long`}
                          </span>
                        </span>
                        <CallBadge call={c} />
                      </summary>
                      <div className="space-y-3 px-5 pb-5 text-sm">
                        {c.summary && <p className="text-ink">{c.summary}</p>}
                        {c.change_note && <p className="text-ink-2">Change: {c.change_note}</p>}
                        {c.answers.length > 0 && (
                          <dl className="space-y-2 rounded-xl bg-sunken p-4">
                            {c.answers.map((a, i) => (
                              <div key={i}>
                                <dt className="text-muted">{a.question}</dt>
                                <dd>{a.meaning || a.transcript || <span className="text-muted">No answer</span>}</dd>
                              </div>
                            ))}
                          </dl>
                        )}
                        {c.error && <p className="text-urgent">{c.error}</p>}
                        {!c.summary && !c.answers.length && !c.error && <p className="text-muted">Nothing recorded.</p>}
                      </div>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-28 lg:self-start">
          <section className="card overflow-hidden">
            <div className="flex items-center gap-4 p-5">
              <Avatar user={{ id: detail.id, email, name: account?.name, image: account?.image }} size="lg" />
              <div className="min-w-0">
                <p className="truncate font-semibold">{email}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  {detail.admin && <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-semibold">Admin</span>}
                  {account?.banned && (
                    <span className="rounded-full bg-urgent-soft px-2 py-0.5 text-xs font-semibold text-urgent">Banned</span>
                  )}
                </div>
              </div>
            </div>
            <dl className="divide-y divide-line border-t border-line">
              <Fact label="Name">{account?.name || "Not given"}</Fact>
              <Fact label="Joined">{account?.created_at ? stamp(account.created_at) : "Unknown"}</Fact>
              <Fact label="Email confirmed">{account ? (account.email_verified ? "Yes" : "No") : "Unknown"}</Fact>
              <Fact label="People">
                {people.length} ({people.filter((p) => p.active).length} active)
              </Fact>
              <Fact label="Calls shown">
                {calls.length}: {answered} answered, {missed} missed
              </Fact>
              <Fact label="Account ID">
                <span className="font-mono text-xs">{detail.id}</span>
              </Fact>
            </dl>
          </section>

          <CreditsCard detail={detail} onChanged={reload} />

          <section>
            <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Alerts</h2>
            {alerts.length === 0 ? (
              <p className="card p-5 text-sm text-muted">No alerts.</p>
            ) : (
              <ul className="card divide-y divide-line">
                {alerts.map((a) => (
                  <li key={a.id} className="space-y-1 px-5 py-4 text-sm">
                    <p className="flex items-center justify-between gap-3">
                      <span className={`font-semibold ${a.level === "urgent" ? "text-urgent" : ""}`}>{a.title}</span>
                      <span className="shrink-0 text-muted">{when(a.created_at)}</span>
                    </p>
                    <p className="text-ink-2">{a.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <p className="px-1 text-sm text-muted">
            Opening an account is logged with your account and the time. Look only to fix a problem the owner reported.
          </p>
        </aside>
      </div>
    </div>
  );
}

function CreditsCard({ detail, onChanged }: { detail: Detail; onChanged: () => void }) {
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function adjust(sign: 1 | -1) {
    const n = Math.trunc(Number(amount));
    if (!Number.isFinite(n) || n <= 0 || n > 100000) return setMessage({ tone: "error", text: "Enter a whole number of credits, 1 to 100000." });
    if (!note.trim()) return setMessage({ tone: "error", text: "Add a short note saying why. The owner sees it in their history." });
    setBusy(true);
    setMessage(null);
    const { data, error } = await backend().rpc("admin_adjust_credits", { target: detail.id, delta: sign * n, note: note.trim() });
    setBusy(false);
    if (error) return setMessage({ tone: "error", text: error.message || friendlyError(error) });
    setAmount("");
    setNote("");
    setMessage({ tone: "ok", text: `${sign > 0 ? "Gave" : "Removed"} ${n} credits. Balance is now ${data}.` });
    onChanged();
  }

  return (
    <section className="card overflow-hidden">
      <div className="flex items-end justify-between gap-4 p-5">
        <div>
          <p className="text-sm font-semibold text-muted">Credits</p>
          <p className={`font-display text-4xl font-medium tabular-nums ${detail.credits <= 0 ? "text-urgent" : ""}`}>{detail.credits}</p>
        </div>
        <p className="text-right text-sm text-muted">1 credit is 1 answered minute</p>
      </div>
      <form
        className="space-y-3 border-t border-line p-5"
        onSubmit={(e) => {
          e.preventDefault();
          adjust(1);
        }}
      >
        <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-2">
          <input
            className="field"
            inputMode="numeric"
            placeholder="25"
            aria-label="Credits"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9]/g, ""))}
          />
          <input className="field" placeholder="Why, for example: Sorry for the outage" aria-label="Note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <button type="submit" className="btn-primary flex-1" disabled={busy}>
            Give
          </button>
          <button type="button" className="btn-ghost flex-1" disabled={busy} onClick={() => adjust(-1)}>
            Remove
          </button>
        </div>
        {message && (
          <p role={message.tone === "error" ? "alert" : "status"} className={`text-sm ${message.tone === "error" ? "text-urgent" : "text-ok"}`}>
            {message.text}
          </p>
        )}
      </form>
      {detail.ledger.length > 0 && (
        <ul className="max-h-80 divide-y divide-line overflow-y-auto border-t border-line">
          {detail.ledger.map((h) => (
            <li key={h.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate font-semibold">{h.note ?? h.kind}</span>
                <span className="block text-muted">
                  {stamp(h.created_at)}
                  {h.kind === "admin" ? ", by an admin" : ""}
                  {h.amount_cents ? `, $${(h.amount_cents / 100).toFixed(2)}` : ""}
                </span>
              </span>
              <span className={`shrink-0 font-semibold tabular-nums ${h.delta > 0 ? "text-ok" : ""}`}>
                {h.delta > 0 ? "+" : ""}
                {h.delta}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function AccountPage() {
  const { id } = useParams<{ id: string }>();
  return (
    <AdminGate>
      <AccountDetail id={id} />
    </AdminGate>
  );
}
