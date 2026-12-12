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

type CountryRow = {
  id: string;
  name: string;
  callable: boolean;
  credits_per_minute: number;
  texting: boolean;
  credits_per_text: number;
  text_channel: "sms" | "whatsapp";
  updated_at: string;
};

type BillingSettings = {
  trial_credits: number;
  trial_days: number;
  cost_cents_per_minute: number;
  max_call_minutes: number;
  plans: { id: string; name: string; calls: number; price_cents: number }[];
  updated_at: string;
};

type Billing = {
  settings: BillingSettings;
  subscribers?: number;
  trialing?: number;
  revenue_cents: number;
  calls_used?: number;
  used?: number;
  used_minutes: number;
  outstanding: number;
  unmatched: { id: number; stripe_ref: string; email: string | null; credits: number | null; amount_cents: number | null; reason: string; created_at: string }[];
};

const sum = (m: Record<string, number>) => Object.values(m).reduce((a, b) => a + b, 0);
const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;

export default function AdminPage() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [billing, setBilling] = useState<Billing | null>(null);
  const [countries, setCountries] = useState<CountryRow[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    const admin = await backend().rpc("is_admin");
    if (admin.data !== true) return setAllowed(false);
    setAllowed(true);
    const [o, c, b] = await Promise.all([
      backend().rpc("admin_overview"),
      backend().from("countries").select("id, name, callable, credits_per_minute, texting, credits_per_text, text_channel, updated_at").order("id"),
      backend().rpc("admin_billing"),
    ]);
    if (o.error || c.error || b.error) return setError(friendlyError((o.error ?? c.error ?? b.error)!));
    setOverview(o.data as Overview);
    setBilling(b.data as Billing);
    const order = COUNTRIES.map((x) => x.id as string);
    setCountries((c.data as CountryRow[]).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)));
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function toggle(row: CountryRow, field: "callable" | "texting") {
    setSaving(row.id);
    setError("");
    const { error: e } = await backend().from("countries").update({ [field]: !row[field] }).eq("id", row.id);
    setSaving(null);
    if (e) return setError(friendlyError(e));
    setCountries((list) => list.map((c) => (c.id === row.id ? { ...c, [field]: !c[field] } : c)));
  }

  async function setRate(row: CountryRow, field: "credits_per_minute" | "credits_per_text", value: number) {
    if (!Number.isInteger(value) || value < 1 || value > 100 || value === row[field]) return;
    setSaving(row.id);
    setError("");
    const { error: e } = await backend().from("countries").update({ [field]: value }).eq("id", row.id);
    setSaving(null);
    if (e) return setError(friendlyError(e));
    setCountries((list) => list.map((c) => (c.id === row.id ? { ...c, [field]: value } : c)));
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
  const b = billing;
  const cost = b?.settings.cost_cents_per_minute ?? 6;
  const tiles: [string, string, string?][] = o && b
    ? [
        ["Accounts", String(o.accounts), `${o.signups_7d} new this week, ${o.accounts_in_use} added someone`],
        ["People", String(o.people), `${o.active_people} active, ${o.declined} said no`],
        ["Calls today", String(sum(o.calls_24h)), `${o.calls_24h.completed ?? 0} completed`],
        ["Calls, 30 days", String(sum(o.calls_30d)), `${o.calls_30d.no_answer ?? 0} missed, ${o.calls_30d.failed ?? 0} failed`],
        ["Talk time, 30 days", `${o.minutes_30d} min`, `About ${usd(o.minutes_30d * cost)} in call minutes`],
        ["Urgent alerts, 30 days", String(o.urgent_30d)],
        ["Sales", usd(b.revenue_cents), `${b.subscribers ?? 0} subscribers, ${b.trialing ?? 0} on free trial`],
        [
          "Cost per answered minute",
          `${cost}¢`,
          "Connect, Lex, Bedrock and email. Plans are priced for adoption, not a high margin.",
        ],
        ["Answered calls used", String(b.calls_used ?? b.used ?? 0), `${b.used_minutes} min talked, about ${usd(b.used_minutes * cost)} in AWS costs`],
        ["Calls left on accounts", String(b.outstanding), "Unused answered-call allowance this period"],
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

      {b && b.unmatched.length > 0 && <Unmatched rows={b.unmatched} onChanged={load} />}

      {b && <BillingEditor settings={b.settings} onSaved={load} />}

      <section>
        <h2 className="font-display text-3xl font-medium">Countries we call and text</h2>
        <p className="mt-1 text-ink-2">
          Switch calls on only after Amazon Connect allows calls there (US, Canada, Mexico and the UK are allowed by
          default). Numbers from a country that is off can be saved, but their calls are skipped. Switch texting on
          only once the texting number (or WhatsApp in Nigeria) is approved for that country.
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
                <div className="space-y-3">
                  <CountryControl
                    rate={c.credits_per_minute}
                    unit="a minute"
                    on={c.callable}
                    onLabel="Calling"
                    what={`Calls to ${c.name}`}
                    disabled={saving === c.id}
                    onRate={(v) => setRate(c, "credits_per_minute", v)}
                    onToggle={() => toggle(c, "callable")}
                  />
                  <CountryControl
                    rate={c.credits_per_text}
                    unit={c.text_channel === "whatsapp" ? "a WhatsApp" : "a text"}
                    on={c.texting}
                    onLabel={c.text_channel === "whatsapp" ? "WhatsApp" : "Texting"}
                    what={`Text alerts to ${c.name}`}
                    disabled={saving === c.id}
                    onRate={(v) => setRate(c, "credits_per_text", v)}
                    onToggle={() => toggle(c, "texting")}
                  />
                </div>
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

function Unmatched({ rows, onChanged }: { rows: Billing["unmatched"]; onChanged: () => void }) {
  const [target, setTarget] = useState<Record<number, string>>({});
  const [error, setError] = useState("");

  async function settle(id: number, credit: boolean) {
    setError("");
    let account = "";
    if (credit) {
      const typed = (target[id] ?? "").trim().toLowerCase();
      if (!typed) return setError("Type the account's email or ID first.");
      const { data, error: e } = await backend().rpc("admin_accounts");
      if (e) return setError(friendlyError(e));
      const match = (data as { id: string; email: string | null }[]).find((a) => a.id.toLowerCase() === typed || a.email?.toLowerCase() === typed);
      if (!match) return setError(`No account matches ${typed}.`);
      account = match.id;
    } else if (!confirm("Mark this payment handled without giving credits? Do this after refunding it in Stripe.")) {
      return;
    }
    const { error: e } = await backend().rpc("admin_resolve_payment", { payment: id, target: account || null });
    if (e) return setError(e.message || friendlyError(e));
    onChanged();
  }

  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Payments to match</h2>
      <p className="mt-1 text-ink-2">Paid in Stripe, but no account matched. Give the credits to the right account, or refund in Stripe and mark it handled.</p>
      {error && <p role="alert" className="mt-3 text-sm text-urgent">{error}</p>}
      <ul className="card mt-5 divide-y divide-line">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-4 px-6 py-4">
            <div className="min-w-0">
              <p className="font-semibold">
                {r.credits ?? "?"} credits, {r.amount_cents !== null ? usd(r.amount_cents) : "amount unknown"}
              </p>
              <p className="text-sm text-muted">
                {r.email ?? "No email"} · {stamp(r.created_at)} · {r.reason}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                className="field w-64 py-1.5"
                placeholder="Account email or ID"
                aria-label="Account to credit"
                value={target[r.id] ?? r.email ?? ""}
                onChange={(e) => setTarget((t) => ({ ...t, [r.id]: e.target.value }))}
              />
              <button className="btn-primary px-4 py-1.5 text-sm" onClick={() => settle(r.id, true)}>
                Give credits
              </button>
              <button className="btn-ghost px-4 py-1.5 text-sm" onClick={() => settle(r.id, false)}>
                Mark handled
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

const FIELDS: { key: "trial_credits" | "trial_days" | "cost_cents_per_minute" | "max_call_minutes"; label: string; hint: string; step: string }[] = [
  { key: "trial_credits", label: "Free trial calls", hint: "Answered calls in the free month, once per email", step: "1" },
  { key: "trial_days", label: "Free trial days", hint: "How long the free trial lasts", step: "1" },
  { key: "cost_cents_per_minute", label: "AWS cost a minute, in cents", hint: "Connect voice, phone line and AI together", step: "0.5" },
  { key: "max_call_minutes", label: "Longest call, in minutes", hint: "Soft stop so one call can’t burn the month", step: "1" },
];

function BillingEditor({ settings, onSaved }: { settings: BillingSettings; onSaved: () => void }) {
  const [form, setForm] = useState(() => Object.fromEntries(FIELDS.map((f) => [f.key, String(settings[f.key])])) as Record<string, string>);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const patch = Object.fromEntries(FIELDS.map((f) => [f.key, Number(form[f.key])]));
    const { error } = await backend().from("billing_settings").update(patch).eq("id", true);
    setBusy(false);
    if (error) return setMessage({ tone: "error", text: friendlyError(error) });
    setMessage({ tone: "ok", text: "Saved." });
    onSaved();
  }

  return (
    <section>
      <h2 className="font-display text-3xl font-medium">Trial and limits</h2>
      <p className="mt-1 text-ink-2">
        One answered call uses one slot on the plan. Stripe prices live on the subscription payment links; change those
        in Stripe if you change plan prices.
      </p>
      <ul className="card mt-5 divide-y divide-line">
        {(settings.plans ?? []).map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 px-6 py-3">
            <span className="font-semibold">{p.name}</span>
            <span className="text-sm text-muted">
              {p.calls} calls · ${(p.price_cents / 100).toFixed(2)}/mo
            </span>
          </li>
        ))}
      </ul>
      <form onSubmit={save} className="card mt-5 grid gap-5 p-6 md:grid-cols-2 xl:grid-cols-4">
        {FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="text-sm font-semibold">{f.label}</span>
            <input
              type="number"
              min={0}
              step={f.step}
              required
              className="field mt-1.5 tabular-nums"
              value={form[f.key]}
              onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
            />
            <span className="mt-1 block text-xs text-muted">{f.hint}</span>
          </label>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-4 md:col-span-2 xl:col-span-4">
          <p className="text-sm font-semibold text-muted">Adoption first: keep monthly prices low even if margin is thin.</p>
          <div className="flex items-center gap-3">
            {message && (
              <span role={message.tone === "error" ? "alert" : "status"} className={`text-sm ${message.tone === "error" ? "text-urgent" : "text-ok"}`}>
                {message.text}
              </span>
            )}
            <button className="btn-primary" disabled={busy}>
              {busy ? "Saving…" : "Save"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

function CountryControl(props: {
  rate: number;
  unit: string;
  on: boolean;
  onLabel: string;
  what: string;
  disabled: boolean;
  onRate: (value: number) => void;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-6">
      <label className="flex items-center gap-2 text-sm text-ink-2">
        <input
          type="number"
          min={1}
          max={100}
          defaultValue={props.rate}
          disabled={props.disabled}
          onBlur={(e) => props.onRate(Number(e.target.value))}
          className="field w-20 py-1.5 text-right tabular-nums"
          aria-label={`Credits ${props.unit}, ${props.what}`}
        />
        <span className="w-24">credits {props.unit}</span>
      </label>
      <button
        role="switch"
        aria-checked={props.on}
        aria-label={props.what}
        disabled={props.disabled}
        onClick={props.onToggle}
        className="flex items-center gap-3 text-sm font-semibold"
      >
        <span className="w-20 text-right text-ink-2">{props.on ? props.onLabel : "Off"}</span>
        <span className={`relative h-[30px] w-[50px] rounded-full transition-colors ${props.on ? "bg-soil" : "bg-silver-500"}`}>
          <span
            className={`seg-on absolute left-0 top-[3px] h-6 w-6 rounded-full transition-transform duration-200 ${
              props.on ? "translate-x-[23px]" : "translate-x-[3px]"
            }`}
          />
        </span>
      </button>
    </div>
  );
}
