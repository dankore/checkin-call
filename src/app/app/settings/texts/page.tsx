"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useShell } from "@/components/AppShell";
import { Notice, SettingsPage } from "@/components/Settings";
import { track } from "@/lib/analytics";
import { backend, friendlyError } from "@/lib/backend";
import { COUNTRIES, country as findCountry, countryForPhone, type CountryId } from "@/lib/countries";
import { creditsText } from "@/lib/format";
import { formatPhone, normalizePhone } from "@/lib/phone";
import type { TextMode, TextPlace, TextSettings } from "@/lib/types";

const MODES: { id: TextMode; title: string; body: string }[] = [
  { id: "alerts", title: "Urgent and missed calls", body: "Only when something needs you." },
  { id: "all", title: "Every check-in", body: "A short note after each call, plus urgent and missed calls." },
  { id: "off", title: "Off", body: "Email only. Your number stays saved." },
];

export default function TextSettingsPage() {
  const { refreshCredits } = useShell();
  const [places, setPlaces] = useState<Record<string, TextPlace> | null>(null);
  const [saved, setSaved] = useState<TextSettings | null | undefined>(undefined);
  const [countryId, setCountryId] = useState<CountryId>("US");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [changing, setChanging] = useState(false);

  async function load() {
    const [c, s] = await Promise.all([
      backend().from("countries").select("id, texting, credits_per_text, text_channel"),
      backend().from("text_settings").select("phone, verified_at, mode, opted_out_at").maybeSingle(),
    ]);
    if (c.data) setPlaces(Object.fromEntries((c.data as TextPlace[]).map((p) => [p.id, p])));
    setSaved((s.data as TextSettings | null) ?? null);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  const anyOn = places ? Object.values(places).some((p) => p.texting) : false;
  const waitingForCode = saved && !saved.verified_at && !changing;
  const verified = saved?.verified_at && !changing;
  const savedPlace = saved ? places?.[countryForPhone(saved.phone).id] : undefined;
  const channel = (p?: TextPlace) => (p?.text_channel === "whatsapp" ? "WhatsApp message" : "text");

  async function sendCode(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const e164 = normalizePhone(phone, countryId);
    const place = findCountry(countryId);
    if (!e164) return setError(`Enter a ${place.name} mobile number, like ${place.example}.`);
    const target = countryForPhone(e164);
    if (!places?.[target.id]?.texting) return setError(`Texts to ${target.name} are coming soon.`);
    setBusy(true);
    const { error: e2 } = await backend().rpc("start_text_verification", { phone: e164 });
    setBusy(false);
    if (e2) return setError(friendlyError(e2));
    track("Text code sent", { country: target.id });
    setChanging(false);
    setPhone("");
    setCode("");
    await load();
  }

  async function confirm(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setBusy(true);
    const { data, error: e2 } = await backend().rpc("confirm_text_code", { code: code.trim() });
    setBusy(false);
    if (e2) return setError(friendlyError(e2));
    if (!data) return setError("That code isn't right or has expired. Check the text, or send a new code.");
    track("Text alerts confirmed");
    setCode("");
    await load();
    refreshCredits();
  }

  async function pickMode(mode: TextMode) {
    if (!saved || mode === saved.mode) return;
    setError("");
    setBusy(true);
    const { error: e2 } = await backend().rpc("set_text_mode", { mode });
    setBusy(false);
    if (e2) return setError(friendlyError(e2));
    track("Text alerts mode", { mode });
    setSaved({ ...saved, mode, opted_out_at: null });
  }

  async function remove() {
    setError("");
    setBusy(true);
    const { error: e2 } = await backend().rpc("remove_text_phone");
    setBusy(false);
    if (e2) return setError(friendlyError(e2));
    track("Text alerts removed");
    setChanging(false);
    await load();
  }

  return (
    <SettingsPage
      title="Text alerts"
      intro="Get your alerts and check-in notes by text as well as email. In Nigeria they come by WhatsApp."
    >
      {saved === undefined || !places ? (
        <section className="card p-6 text-ink-2">Loading…</section>
      ) : !anyOn && !saved ? (
        <section className="card space-y-2 p-6">
          <p className="font-semibold">Coming soon</p>
          <p className="text-ink-2">
            Phone carriers are reviewing our texting number. Once they approve it, you can turn on text alerts here.
          </p>
        </section>
      ) : verified && saved ? (
        <section className="card space-y-5 p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="label">Your mobile</p>
              <p className="text-ink-2">{formatPhone(saved.phone)}</p>
            </div>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost" disabled={busy} onClick={() => setChanging(true)}>
                Change
              </button>
              <button type="button" className="btn-ghost text-urgent" disabled={busy} onClick={remove}>
                Remove
              </button>
            </div>
          </div>
          {saved.opted_out_at && saved.mode === "off" && (
            <Notice>
              You replied STOP, so texts are off. To turn them back on, reply START to our number, then pick an option below.
            </Notice>
          )}
          <fieldset className="space-y-2">
            <legend className="label">Send me a {channel(savedPlace)} for</legend>
            {MODES.map((m) => (
              <label
                key={m.id}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 ${
                  saved.mode === m.id ? "border-ink/40 bg-ink/[0.04]" : "border-rule"
                }`}
              >
                <input
                  type="radio"
                  name="mode"
                  className="mt-1"
                  checked={saved.mode === m.id}
                  disabled={busy}
                  onChange={() => pickMode(m.id)}
                />
                <span>
                  <span className="block font-semibold">{m.title}</span>
                  <span className="block text-sm text-ink-2">{m.body}</span>
                </span>
              </label>
            ))}
          </fieldset>
          {error && <Notice>{error}</Notice>}
          {savedPlace && (
            <p className="hint">
              Each {channel(savedPlace)} uses {creditsText(savedPlace.credits_per_text)}. A long one can count as two.
              If you run out of credits, emails still arrive.
            </p>
          )}
        </section>
      ) : waitingForCode && saved ? (
        <section className="card space-y-5 p-6">
          <p className="text-ink-2">
            We sent a 6-digit code to <strong>{formatPhone(saved.phone)}</strong>. It can take a minute to arrive.
          </p>
          <form onSubmit={confirm} className="space-y-4">
            <div>
              <label className="label" htmlFor="code">
                Code
              </label>
              <input
                id="code"
                className="field tracking-[0.3em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
              />
            </div>
            {error && <Notice>{error}</Notice>}
            <button className="btn-primary w-full" disabled={busy || code.length !== 6}>
              {busy ? "Checking…" : "Confirm"}
            </button>
          </form>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" disabled={busy} onClick={() => setChanging(true)}>
              Use a different number
            </button>
            <button type="button" className="btn-ghost" disabled={busy} onClick={remove}>
              Cancel
            </button>
          </div>
        </section>
      ) : (
        <section className="card space-y-5 p-6">
          <form onSubmit={sendCode} className="space-y-4">
            <div>
              <label className="label" htmlFor="mobile">
                Your mobile number
              </label>
              <div className="flex gap-2">
                <select
                  aria-label="Country"
                  className="field w-28 shrink-0"
                  value={countryId}
                  onChange={(e) => setCountryId(e.target.value as CountryId)}
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.id === "US" ? "US/CA" : c.id} {c.dial}
                    </option>
                  ))}
                </select>
                <input
                  id="mobile"
                  className="field"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder={findCountry(countryId).example}
                />
              </div>
              <p className="hint">
                {places[countryId]?.texting
                  ? `Your own number only. We'll ${places[countryId].text_channel === "whatsapp" ? "WhatsApp" : "text"} you a code to confirm it. Each alert uses ${creditsText(places[countryId].credits_per_text)}.`
                  : `Texts to ${findCountry(countryId).name} are coming soon.`}
              </p>
            </div>
            {error && <Notice>{error}</Notice>}
            <button className="btn-primary w-full" disabled={busy || !phone.trim() || !places[countryId]?.texting}>
              {busy ? "Sending…" : "Send code"}
            </button>
            {changing && (
              <button type="button" className="btn-ghost w-full" onClick={() => setChanging(false)}>
                Keep my current number
              </button>
            )}
          </form>
          <p className="text-sm text-muted">
            By sending a code you agree to get CheckIn Call alerts at this number. How often depends on your check-ins.
            Message and data rates may apply. Reply STOP to stop, HELP for help. See our{" "}
            <Link href="/terms" className="underline">
              Terms
            </Link>{" "}
            and{" "}
            <Link href="/privacy" className="underline">
              Privacy policy
            </Link>
            .
          </p>
        </section>
      )}
    </SettingsPage>
  );
}
