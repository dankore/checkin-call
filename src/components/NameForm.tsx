"use client";

import { useState } from "react";
import { backend, friendlyError } from "@/lib/backend";
import { useShell } from "./AppShell";

/** Saves the account's display name, then calls onSaved. */
export function NameForm({
  submitLabel,
  onSaved,
  children,
}: {
  submitLabel: string;
  onSaved: () => void;
  children?: React.ReactNode;
}) {
  const { user, rename } = useShell();
  const [name, setName] = useState(user.name ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-5">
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
        {busy ? "Saving…" : submitLabel}
      </button>
      {children}
    </form>
  );
}
