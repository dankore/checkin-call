"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useShell } from "@/components/AppShell";
import { backend, friendlyError } from "@/lib/backend";

export default function WelcomePage() {
  const router = useRouter();
  const { user, rename } = useShell();
  const [name, setName] = useState(user.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const returning = Boolean(user.name);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const value = name.trim();
    if (!value) return;
    setBusy(true);
    setError("");
    const result = await backend().auth.updateUser({ name: value });
    setBusy(false);
    if (result.error) return setError(friendlyError(result.error));
    rename(value);
    router.replace(returning ? "/app/settings" : "/app");
  }

  return (
    <div className="mx-auto max-w-md pt-4 md:pt-10">
      <form onSubmit={save} className="card space-y-5 p-8">
        <div>
          <p className="text-sm font-semibold text-gold-text">{returning ? "Your name" : "You’re in"}</p>
          <h1 className="mt-1 font-display text-3xl font-medium">What should we call you?</h1>
          <p className="mt-2 text-sm text-muted">
            We use it in your emails and to fill in who the calls are from. You can change it any time.
          </p>
        </div>
        <div>
          <label className="label" htmlFor="name">
            Your name
          </label>
          <input
            id="name"
            className="field"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoFocus
            maxLength={60}
            autoComplete="name"
            placeholder="Fatima"
          />
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-urgent-soft px-3 py-2 text-sm text-urgent">
            {error}
          </p>
        )}
        <button className="btn-primary w-full py-3" disabled={busy || !name.trim()}>
          {busy ? "Saving…" : "Continue"}
        </button>
        <p className="text-center text-sm">
          <Link href={returning ? "/app/settings" : "/app"} className="btn-quiet">
            {returning ? "Cancel" : "Skip for now"}
          </Link>
        </p>
      </form>
    </div>
  );
}
