"use client";

import { useState } from "react";
import { useShell } from "@/components/AppShell";
import { Notice, SettingsPage } from "@/components/Settings";
import { backend, friendlyError } from "@/lib/backend";

export default function EmailSettings() {
  const { user } = useShell();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sentTo, setSentTo] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const newEmail = email.trim().toLowerCase();
    if (newEmail === user.email.toLowerCase()) return setError("That’s already your email.");
    setBusy(true);
    setError("");
    const result = await backend().auth.changeEmail({
      newEmail,
      callbackURL: `${window.location.origin}/app/settings`,
    });
    setBusy(false);
    if (result.error) return setError(friendlyError(result.error));
    setSentTo(newEmail);
    setEmail("");
  }

  return (
    <SettingsPage title="Email address" intro="Where your sign-in codes and check-in notes go.">
      <section className="card space-y-5 p-6">
        <div>
          <p className="label">Current email</p>
          <p className="break-all text-ink-2">{user.email}</p>
        </div>
        {sentTo ? (
          <Notice tone="ok">
            Two quick steps. First, open the link we just sent to <strong className="break-all">{user.email}</strong>.
            Then we’ll send one to <strong className="break-all">{sentTo}</strong>; open that too, and you’re
            switched. Until then, keep signing in with your current email.
          </Notice>
        ) : (
          <form onSubmit={save} className="space-y-4">
            <div>
              <label className="label" htmlFor="new-email">
                New email
              </label>
              <input
                id="new-email"
                type="email"
                inputMode="email"
                autoComplete="email"
                className="field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="you@example.com"
              />
              <p className="hint">Both addresses confirm by email before anything changes.</p>
            </div>
            {error && <Notice>{error}</Notice>}
            <button className="btn-primary w-full" disabled={busy || !email.trim()}>
              {busy ? "Sending…" : "Change email"}
            </button>
          </form>
        )}
      </section>
      <p className="px-1 text-sm text-muted">
        The people you call are not affected. Alert emails you added to a check-in stay as they are.
      </p>
    </SettingsPage>
  );
}
