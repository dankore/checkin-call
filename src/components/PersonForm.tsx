"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { track } from "@/lib/analytics";
import { backend, friendlyError } from "@/lib/backend";
import { COUNTRIES, country as findCountry, countryForPhone, type CountryId } from "@/lib/countries";
import { localPhone, normalizePhone } from "@/lib/phone";
import { describeTime, TIME_ZONES } from "@/lib/schedule";
import { DAY_NAMES, template as findTemplate, TEMPLATES, type TemplateId, VOICES } from "@/lib/templates";
import type { Person } from "@/lib/types";
import { useUser } from "./AppShell";

type Draft = {
  template: TemplateId;
  name: string;
  country: CountryId;
  phone: string;
  from_name: string;
  questions: string[];
  days: number[];
  call_time: string;
  timezone: string;
  voice: string;
  alert_emails: string;
  notes: string;
  max_retries: number;
};

function browserZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return TIME_ZONES.some((z) => z.id === zone) ? zone : "America/Chicago";
}

export function PersonForm({ person }: { person?: Person }) {
  const router = useRouter();
  const user = useUser();
  const [draft, setDraft] = useState<Draft>(() =>
    person
      ? {
          template: person.template,
          name: person.name,
          country: countryForPhone(person.phone).id,
          phone: localPhone(person.phone),
          from_name: person.from_name,
          questions: person.questions,
          days: person.days,
          call_time: person.call_time.slice(0, 5),
          timezone: person.timezone,
          voice: person.voice,
          alert_emails: person.alert_emails.join(", "),
          notes: person.notes,
          max_retries: person.max_retries,
        }
      : {
          template: "student",
          name: "",
          country: "US",
          phone: "",
          from_name: user.name ?? "",
          questions: findTemplate("student").questions,
          days: findTemplate("student").days,
          call_time: findTemplate("student").time,
          timezone: browserZone(),
          voice: "Joanna",
          alert_emails: user.email,
          notes: "",
          max_retries: 2,
        },
  );
  const [callable, setCallable] = useState<Record<string, boolean>>({ US: true });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    backend()
      .from("countries")
      .select("id, callable")
      .then(({ data }) => {
        if (data) setCallable(Object.fromEntries((data as { id: string; callable: boolean }[]).map((c) => [c.id, c.callable])));
      });
  }, []);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }));

  function pickTemplate(id: TemplateId) {
    const t = findTemplate(id);
    setDraft((d) => ({ ...d, template: id, questions: t.questions, days: t.days, call_time: t.time }));
  }

  function pickCountry(id: CountryId) {
    const zone = findCountry(id).defaultZone;
    setDraft((d) => ({
      ...d,
      country: id,
      timezone: id === "US" ? (d.timezone.startsWith("America/") || d.timezone.startsWith("Pacific/") ? d.timezone : zone) : zone,
    }));
  }

  function toggleDay(day: number) {
    set("days", draft.days.includes(day) ? draft.days.filter((d) => d !== day) : [...draft.days, day].sort());
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const phone = normalizePhone(draft.phone, draft.country);
    const place = findCountry(draft.country);
    if (!phone) return setError(`Enter a ${place.name} phone number, like ${place.example}.`);
    const target = countryForPhone(phone);
    if (!callable[target.id]) {
      return setError(`Calls to ${target.name} aren't switched on yet. We're waiting on our phone provider.`);
    }
    const questions = draft.questions.map((q) => q.trim()).filter(Boolean);
    if (questions.length === 0) return setError("Add at least one question.");
    if (draft.days.length === 0) return setError("Pick at least one day.");
    const emails = draft.alert_emails
      .split(/[,\s]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (emails.length === 0 || emails.length > 3 || emails.some((m) => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m))) {
      return setError("Enter one to three email addresses for summaries and alerts.");
    }
    const row = {
      name: draft.name.trim(),
      phone,
      from_name: draft.from_name.trim(),
      template: draft.template,
      questions,
      days: draft.days,
      call_time: draft.call_time,
      timezone: draft.timezone,
      voice: draft.voice,
      alert_emails: emails,
      notes: draft.notes.trim(),
      max_retries: draft.max_retries,
    };
    setBusy(true);
    const result = person
      ? await backend().from("people").update(row).eq("id", person.id).select("id").single()
      : await backend().from("people").insert(row).select("id").single();
    setBusy(false);
    if (result.error) return setError(friendlyError(result.error));
    track(person ? "Check-in edited" : "Check-in created", {
      template: draft.template,
      country: target.id,
      questions: questions.length,
      days: draft.days.length,
      voice: draft.voice,
    });
    router.push(`/app/p/${(result.data as { id: string }).id}`);
  }

  return (
    <form onSubmit={save} className="space-y-8">
      {!person && (
        <section>
          <h2 className="label">Who is this check-in for?</h2>
          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {TEMPLATES.map((t) => (
              <button
                type="button"
                key={t.id}
                onClick={() => pickTemplate(t.id)}
                className={`rounded-[var(--radius-control)] p-4 text-left transition ${
                  draft.template === t.id
                    ? "seg-on"
                    : "seg-off"
                }`}
              >
                <span className="block font-semibold">{t.label}</span>
                <span className="mt-1 block text-xs opacity-75">{t.blurb}</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="card grid gap-5 p-6 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor="name">
            Their name
          </label>
          <input
            id="name"
            className="field"
            value={draft.name}
            onChange={(e) => set("name", e.target.value)}
            required
            maxLength={60}
            placeholder="Ahmed"
          />
          <p className="hint">The voice greets them by this name.</p>
        </div>
        <div>
          <label className="label" htmlFor="phone">
            Their phone number
          </label>
          <div className="flex gap-2">
            <select
              aria-label="Country"
              className="field w-28 shrink-0"
              value={draft.country}
              onChange={(e) => pickCountry(e.target.value as CountryId)}
            >
              {COUNTRIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.id === "US" ? "US/CA" : c.id} {c.dial}
                </option>
              ))}
            </select>
            <input
              id="phone"
              className="field"
              value={draft.phone}
              onChange={(e) => set("phone", e.target.value)}
              required
              inputMode="tel"
              autoComplete="off"
              placeholder={findCountry(draft.country).example}
            />
          </div>
          <p className="hint">
            {callable[draft.country]
              ? `Any phone works, even a flip phone. Calls end with the local emergency number (${findCountry(draft.country).emergency.number}).`
              : `Calls to ${findCountry(draft.country).name} are coming soon.`}
          </p>
        </div>
        <div>
          <label className="label" htmlFor="from">
            Who is the call from?
          </label>
          <input
            id="from"
            className="field"
            value={draft.from_name}
            onChange={(e) => set("from_name", e.target.value)}
            required
            maxLength={60}
            placeholder="Mom"
          />
          <p className="hint">“Hi Ahmed, it’s your check-in call from Mom.”</p>
        </div>
        <div>
          <label className="label" htmlFor="voice">
            Voice
          </label>
          <select id="voice" className="field" value={draft.voice} onChange={(e) => set("voice", e.target.value)}>
            {VOICES.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="card space-y-4 p-6">
        <div>
          <h2 className="label">Questions</h2>
          <p className="hint -mt-1">Up to five. Short, open questions work best. They answer by talking.</p>
        </div>
        {draft.questions.map((q, i) => (
          <div key={i} className="flex gap-2">
            <span className="mt-2.5 w-5 shrink-0 text-sm font-semibold text-muted">{i + 1}.</span>
            <input
              className="field"
              value={q}
              maxLength={160}
              aria-label={`Question ${i + 1}`}
              onChange={(e) => set("questions", draft.questions.map((x, j) => (j === i ? e.target.value : x)))}
            />
            <button
              type="button"
              className="btn-ghost shrink-0 px-3"
              aria-label={`Remove question ${i + 1}`}
              disabled={draft.questions.length === 1}
              onClick={() => set("questions", draft.questions.filter((_, j) => j !== i))}
            >
              ✕
            </button>
          </div>
        ))}
        {draft.questions.length < 5 && (
          <button type="button" className="btn-ghost" onClick={() => set("questions", [...draft.questions, ""])}>
            + Add a question
          </button>
        )}
      </section>

      <section className="card grid gap-5 p-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <h2 className="label">Days</h2>
          <div className="flex flex-wrap gap-2">
            {DAY_NAMES.map((label, day) => (
              <button
                type="button"
                key={label}
                aria-pressed={draft.days.includes(day)}
                onClick={() => toggleDay(day)}
                className={`h-11 w-14 rounded-[var(--radius-sm)] text-sm font-semibold transition ${
                  draft.days.includes(day)
                    ? "seg-on"
                    : "seg-off"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <label className="label" htmlFor="time">
            Time
          </label>
          <input
            id="time"
            type="time"
            className="field"
            value={draft.call_time}
            onChange={(e) => set("call_time", e.target.value)}
            required
          />
          <p className="hint">{describeTime(draft.call_time || "00:00")} in their time zone.</p>
        </div>
        <div>
          <label className="label" htmlFor="tz">
            Their time zone
          </label>
          <select id="tz" className="field" value={draft.timezone} onChange={(e) => set("timezone", e.target.value)}>
            {TIME_ZONES.map((z) => (
              <option key={z.id} value={z.id}>
                {z.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="retries">
            If they don’t answer
          </label>
          <select
            id="retries"
            className="field"
            value={draft.max_retries}
            onChange={(e) => set("max_retries", Number(e.target.value))}
          >
            <option value={0}>Don’t retry, just tell me</option>
            <option value={1}>Try once more, 10 minutes later</option>
            <option value={2}>Try twice more, 10 minutes apart</option>
            <option value={3}>Try three more times</option>
          </select>
        </div>
      </section>

      <section className="card grid gap-5 p-6">
        <div>
          <label className="label" htmlFor="emails">
            Send summaries and alerts to
          </label>
          <input
            id="emails"
            className="field"
            value={draft.alert_emails}
            onChange={(e) => set("alert_emails", e.target.value)}
            required
          />
          <p className="hint">Up to three emails, separated by commas.</p>
        </div>
        <div>
          <label className="label" htmlFor="notes">
            Anything the summary should keep in mind? (optional)
          </label>
          <textarea
            id="notes"
            className="field min-h-20"
            value={draft.notes}
            maxLength={500}
            onChange={(e) => set("notes", e.target.value)}
            placeholder="He has a big exam week in December. She takes blood pressure medicine every morning."
          />
        </div>
      </section>

      {error && (
        <p role="alert" className="rounded-xl bg-urgent-soft px-4 py-3 text-sm text-urgent">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <button className="btn-primary px-6 py-3" disabled={busy}>
          {busy ? "Saving…" : person ? "Save changes" : "Save check-in"}
        </button>
        <button type="button" className="btn-ghost px-6 py-3" onClick={() => router.back()}>
          Cancel
        </button>
      </div>
    </form>
  );
}
