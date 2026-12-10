"use client";

import { useState } from "react";
import { useShell } from "@/components/AppShell";
import { Notice, SettingsPage } from "@/components/Settings";
import { backend, friendlyError } from "@/lib/backend";

export default function DataSettings() {
  const { user } = useShell();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setBusy(true);
    setError("");
    const db = backend();
    const [people, calls, alerts, credits] = await Promise.all([
      db.from("people").select("*").order("created_at"),
      db.from("calls").select("*").order("created_at"),
      db.from("alerts").select("*").order("created_at"),
      db.rpc("my_credits"),
    ]);
    setBusy(false);
    const failed = people.error ?? calls.error ?? alerts.error ?? credits.error;
    if (failed) return setError(friendlyError(failed));

    const file = {
      exported_at: new Date().toISOString(),
      account: { id: user.id, email: user.email, name: user.name ?? null },
      people: people.data,
      calls: calls.data,
      alerts: alerts.data,
      credits: credits.data,
    };
    const url = URL.createObjectURL(new Blob([JSON.stringify(file, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `checkin-call-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <SettingsPage title="Download your data" intro="A copy of everything CheckIn Call keeps for your account.">
      <section className="card space-y-4 p-6">
        <ul className="list-disc space-y-1.5 pl-5 text-ink-2">
          <li>Everyone you set up: names, numbers, schedules and questions</li>
          <li>Every call: when it rang, what was said, and the summary note</li>
          <li>Every alert we sent you</li>
          <li>Your credit balance and history</li>
        </ul>
        <p className="text-sm text-muted">
          It downloads as one JSON file you can open in any text editor. We never keep call audio, so there is none to
          include.
        </p>
        {error && <Notice>{error}</Notice>}
        <button className="btn-primary w-full" disabled={busy} onClick={download}>
          {busy ? "Preparing…" : "Download my data"}
        </button>
      </section>
    </SettingsPage>
  );
}
