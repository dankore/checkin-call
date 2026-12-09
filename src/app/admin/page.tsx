"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { backend, friendlyError } from "@/lib/backend";
import { COUNTRIES } from "@/lib/countries";
import { STATUS_TEXT, stamp } from "@/lib/format";
import type { Call } from "@/lib/types";

type Overview = {
  accounts: number;
  accounts_in_use: number;
  signups_7d: number;
  people: number;
  active_people: number;
  declined: number;
  calls_24h: Record<string, number>;
  calls_30d: Record<string, number>;
  minutes_30d: number;
  urgent_30d: number;
  recent: (Pick<Call, "id" | "status" | "reason" | "attempt" | "created_at" | "answered_at" | "ended_at" | "mood" | "concern" | "error"> & {
    country: string;
    owner_id: string;
    owner_email: string | null;
  })[];
};

type CountryRow = { id: string; name: string; callable: boolean; updated_at: string };

const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
const CENTS_PER_MINUTE = 3;

export default function AdminPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    const admin = await backend().rpc("is_admin");
    if (admin.data !== true) return setAllowed(false);
    setAllowed(true);
    const [o, c] = await Promise.all([
      backend().rpc("admin_overview"),
      backend().from("countries").select("id, name, callable, updated_at").order("id"),
    ]);
    if (o.error || c.error) return setError(friendlyError((o.error ?? c.error)!));
    setOverview(o.data as Overview);
    const order = COUNTRIES.map((x) => x.id as string);
    setCountries((c.data as CountryRow[]).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function toggle(row: CountryRow) {
    setSaving(row.id);
    setError("");
    const { error: e } = await backend().from("countries").update({ callable: !row.callable }).eq("id", row.id);
    setSaving(null);
    if (e) return setError(friendlyError(e));
    setCountries((list) => list.map((c) => (c.id === row.id ? { ...c, callable: !c.callable } : c)));
  }

  if (allowed === null) return <p className="text-muted">Loading…</p>;
  if (!allowed) {
    return (
      <div className="card p-8">
        <h1 className="font-display text-3xl font-medium">Admins only</h1>
        <p className="mt-2 text-ink-2">This page is for the people who run CheckIn Call.</p>
      </div>
    );
  }

  const o = overview;
  const tiles: [string, string, string?][] = o
    ? [
        ["Accounts", String(o.accounts), `${o.signups_7d} new this week, ${o.accounts_in_use} added someone`],
        ["People", String(o.people), `${o.active_people} active, ${o.declined} said no`],
        ["Calls today", String(sum(o.calls_24h)), `${o.calls_24h.completed ?? 0} completed`],
        ["Calls, 30 days", String(sum(o.calls_30d)), `${o.calls_30d.no_answer ?? 0} missed, ${o.calls_30d.failed ?? 0} failed`],
        ["Talk time, 30 days", `${o.minutes_30d} min`, `About $${((o.minutes_30d * CENTS_PER_MINUTE) / 100).toFixed(2)} in call minutes`],
        ["Urgent alerts, 30 days", String(o.urgent_30d)],
      ]
    : [];

  return (
    <div className="space-y-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-muted">Admin</p>
          <h1 className="font-display text-4xl font-medium tracking-[-0.012em]">How CheckIn Call is doing</h1>
        </div>
        <div className="flex gap-3">
          <Link href="/admin/accounts" className="btn-primary">
            See accounts
          </Link>
          <button className="btn-ghost" onClick={load}>
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <p role="alert" className="rounded-[var(--radius-control)] bg-urgent-soft px-4 py-3 text-sm text-urgent">
          {error}
        </p>
      )}

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="card p-6">
            <p className="text-sm font-semibold text-muted">{label}</p>
            <p className="mt-1 font-display text-4xl font-medium tabular-nums">{value}</p>
            {sub && <p className="mt-1 text-sm text-ink-2">{sub}</p>}
          </div>
        ))}
      </section>

      <section>
        <h2 className="font-display text-3xl font-medium">Countries we call</h2>
        <p className="mt-1 text-ink-2">
          Switch a country on only after Amazon Connect allows calls there (US, Canada, Mexico and the UK are allowed
          by default). Numbers from a country that is off can be saved, but their calls are skipped.
        </p>
        <ul className="card mt-5 divide-y divide-line">
          {countries.map((c) => {
            const info = COUNTRIES.find((x) => x.id === c.id);
            return (
              <li key={c.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
                <div>
                  <p className="font-semibold">
                    {c.name} <span className="font-normal text-muted">{info?.dial}</span>
                  </p>
                  <p className="text-sm text-muted">
                    Goodbye says: call {info?.emergency.number}
                    {info?.crisis ? `, or ${info.crisis.number}` : ""}
                  </p>
                </div>
                <button
                  role="switch"
                  aria-checked={c.callable}
                  aria-label={`Calls to ${c.name}`}
                  disabled={saving === c.id}
                  onClick={() => toggle(c)}
                  className="flex items-center gap-3 text-sm font-semibold"
                >
                  <span className="w-20 text-right text-ink-2">{c.callable ? "Calling" : "Off"}</span>
                  <span
                    className={`relative h-[30px] w-[50px] rounded-full transition-colors ${c.callable ? "bg-soil" : "bg-silver-500"}`}
                  >
                    <span
                      className={`seg-on absolute left-0 top-[3px] h-6 w-6 rounded-full transition-transform duration-200 ${
                        c.callable ? "translate-x-[23px]" : "translate-x-[3px]"
                      }`}
                    />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <h2 className="font-display text-3xl font-medium">Latest calls</h2>
        <p className="mt-1 text-ink-2">Across every account. Open an account to see its people and answers.</p>
        <div className="card mt-5 overflow-x-auto">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="text-muted">
              <tr>
                {["When", "Account", "Country", "Kind", "Status", "Length", "Mood", "Note"].map((h) => (
                  <th key={h} className="px-5 py-3 font-semibold">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {o?.recent.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-6 text-muted">
                    No calls yet.
                  </td>
                </tr>
              )}
              {o?.recent.map((c) => {
                const secs =
                  c.answered_at && c.ended_at
                    ? Math.round((new Date(c.ended_at).getTime() - new Date(c.answered_at).getTime()) / 1000)
                    : null;
                return (
                  <tr key={c.id}>
                    <td className="px-5 py-3 whitespace-nowrap tabular-nums">{stamp(c.created_at)}</td>
                    <td className="max-w-[14rem] truncate px-5 py-3">
                      <Link href={`/admin/accounts/${c.owner_id}`} className="font-semibold hover:underline">
                        {c.owner_email ?? "Open account"}
                      </Link>
                    </td>
                    <td className="px-5 py-3">{c.country}</td>
                    <td className="px-5 py-3">
                      {c.reason === "manual" ? "Call now" : c.reason === "retry" ? `Retry ${c.attempt}` : "Scheduled"}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                          c.status === "completed"
                            ? "bg-ok-soft text-ok"
                            : c.status === "failed" || c.status === "no_answer"
                              ? "bg-urgent-soft text-urgent"
                              : "bg-sunken text-muted"
                        }`}
                      >
                        {STATUS_TEXT[c.status]}
                      </span>
                    </td>
                    <td className="px-5 py-3 tabular-nums">{secs !== null ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, "0")}` : ""}</td>
                    <td className="px-5 py-3">{c.mood ?? ""}</td>
                    <td className="max-w-[16rem] truncate px-5 py-3 text-muted" title={c.error ?? ""}>
                      {c.concern && c.concern !== "none" ? c.concern : (c.error ?? "")}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
