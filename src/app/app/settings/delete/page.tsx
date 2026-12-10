"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useShell } from "@/components/AppShell";
import { Notice, SettingsGroup, SettingsPage } from "@/components/Settings";
import { track } from "@/lib/analytics";
import { backend, friendlyError, rememberUser } from "@/lib/backend";

export default function DeleteAccount() {
  const router = useRouter();
  const { user } = useShell();
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const confirmed = confirm.trim().toLowerCase() === "delete";

  async function remove(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmed) return;
    setBusy(true);
    setError("");
    const result = await backend().rpc("delete_my_account");
    if (result.error) {
      setBusy(false);
      return setError(friendlyError(result.error));
    }
    track("Account deleted");
    await backend().auth.revokeSessions();
    rememberUser(null);
    router.replace("/?deleted=1");
  }

  return (
    <SettingsPage title="Delete account" intro={`This deletes ${user.email} and everything in it.`}>
      <SettingsGroup title="This will" footer={<span className="font-semibold text-urgent">It can’t be undone.</span>}>
        {[
          "Stop every scheduled call right away",
          "Delete everyone you set up, with their calls and notes",
          "Delete your sign-in, on every device",
        ].map((line) => (
          <p key={line} className="px-5 py-3.5 text-ink-2">
            {line}
          </p>
        ))}
      </SettingsGroup>

      <SettingsGroup>
        <p className="px-5 py-4 text-ink-2">
          Only need a break? Pause a check-in from its page instead, and nothing is lost. Want a copy first?{" "}
          <Link href="/app/settings/data" className="btn-quiet">
            Download your data
          </Link>
          .
        </p>
      </SettingsGroup>

      <form onSubmit={remove} className="card space-y-4 p-6">
        <div>
          <label className="label" htmlFor="confirm">
            Type <strong>delete</strong> to confirm
          </label>
          <input
            id="confirm"
            className="field"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            placeholder="delete"
          />
        </div>
        {error && <Notice>{error}</Notice>}
        <button className="btn-danger w-full" disabled={!confirmed || busy}>
          {busy ? "Deleting…" : "Delete my account"}
        </button>
      </form>
    </SettingsPage>
  );
}
