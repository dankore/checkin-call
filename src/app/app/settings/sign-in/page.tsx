"use client";

import { useCallback, useEffect, useState } from "react";
import { Notice, SettingsGroup, SettingsPage, SettingsRow } from "@/components/Settings";
import { backend, friendlyError } from "@/lib/backend";

type Account = { id: string; providerId: string };
type Device = { id: string; token: string; createdAt: string; updatedAt: string; userAgent?: string | null };

export default function SignInSettings() {
  const [accounts, setAccounts] = useState<Account[] | null>(null);
  const [devices, setDevices] = useState<Device[] | null>(null);
  const [current, setCurrent] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const apply = useCallback((found: Awaited<ReturnType<typeof fetchSignIns>>) => {
    setAccounts(found.accounts);
    setDevices(found.devices);
    setCurrent(found.current);
    if (found.error) setError(found.error);
  }, []);

  const load = useCallback(() => fetchSignIns().then(apply), [apply]);

  useEffect(() => {
    let alive = true;
    fetchSignIns().then((found) => alive && apply(found));
    return () => {
      alive = false;
    };
  }, [apply]);

  const google = accounts?.find((a) => a.providerId === "google");

  async function linkGoogle() {
    setBusy("link");
    setError("");
    const result = await backend().auth.linkAccount({
      provider: "google",
      callbackURL: `${window.location.origin}/app/settings/sign-in`,
    });
    if (result.error || !result.data?.url) {
      setBusy("");
      return setError(friendlyError(result.error));
    }
    window.location.assign(result.data.url);
  }

  async function unlinkGoogle() {
    if (!google) return;
    setBusy("unlink");
    setError("");
    const result = await backend().auth.unlinkAccount({ accountId: google.id });
    setBusy("");
    if (result.error) return setError(friendlyError(result.error));
    setDone("Google is unlinked. You can still sign in with a code sent to your email.");
    load();
  }

  async function signOutOthers() {
    setBusy("others");
    setError("");
    const result = await backend().auth.revokeOtherSessions();
    setBusy("");
    if (result.error) return setError(friendlyError(result.error));
    setDone("Signed out everywhere else. This device stays signed in.");
    load();
  }

  const others = devices?.filter((d) => d.id !== current) ?? [];

  return (
    <SettingsPage title="Sign-in and devices" intro="How you get into CheckIn Call, and where you’re signed in now.">
      {error && <Notice>{error}</Notice>}
      {done && <Notice tone="ok">{done}</Notice>}

      <SettingsGroup
        title="Ways to sign in"
        footer="There’s no password to remember or reset. Each time, we email you a 6-digit code, or you use Google."
      >
        <SettingsRow title="Email code" body="Always on. Codes go to your account email.">
          <span className="text-sm font-semibold text-muted">On</span>
        </SettingsRow>
        <SettingsRow
          title="Google"
          body={accounts === null ? "Checking…" : google ? "Linked. One tap to sign in." : "Sign in with your Google account."}
        >
          {accounts !== null &&
            (google ? (
              <button className="btn-ghost min-h-10 px-4" disabled={busy !== ""} onClick={unlinkGoogle}>
                {busy === "unlink" ? "Unlinking…" : "Unlink"}
              </button>
            ) : (
              <button className="btn-ghost min-h-10 px-4" disabled={busy !== ""} onClick={linkGoogle}>
                {busy === "link" ? "Opening Google…" : "Link Google"}
              </button>
            ))}
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup
        title="Where you’re signed in"
        footer="Don’t recognize a device? Sign out everywhere else, then check your email account is secure."
      >
        {devices === null ? (
          <SettingsRow title="Loading…" />
        ) : (
          devices.map((d) => {
            const here = d.id === current;
            return (
              <SettingsRow
                key={d.id}
                title={describeDevice(d.userAgent)}
                body={here ? "This device" : `Last active ${when(d.updatedAt)}`}
              >
                {here && <span className="seg-on rounded-full px-2.5 py-0.5 text-xs font-semibold">You’re here</span>}
              </SettingsRow>
            );
          })
        )}
      </SettingsGroup>

      <button className="btn-ghost w-full" disabled={busy !== "" || others.length === 0} onClick={signOutOthers}>
        {busy === "others" ? "Signing out…" : others.length ? "Sign out of all other devices" : "No other devices"}
      </button>
    </SettingsPage>
  );
}

async function fetchSignIns() {
  const auth = backend().auth;
  // The raw session carries the id that list-sessions uses; getSession() maps it away.
  const [a, s, me] = await Promise.all([
    auth.listAccounts(),
    auth.listSessions(),
    auth.$fetch("/get-session").catch(() => null),
  ]);
  const raw = me as { session?: { id?: string } } | null;
  return {
    accounts: (a.data?.accounts as Account[]) ?? [],
    devices: ((s.data?.sessions as Device[]) ?? []).sort((x, y) => y.updatedAt.localeCompare(x.updatedAt)),
    current: raw?.session?.id ?? "",
    error: a.error || s.error ? friendlyError(a.error ?? s.error) : "",
  };
}

function describeDevice(ua?: string | null): string {
  if (!ua) return "Unknown device";
  const os = /iPhone/.test(ua)
    ? "iPhone"
    : /iPad/.test(ua)
      ? "iPad"
      : /Android/.test(ua)
        ? "Android"
        : /Mac OS X/.test(ua)
          ? "Mac"
          : /Windows/.test(ua)
            ? "Windows"
            : /Linux/.test(ua)
              ? "Linux"
              : "Device";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /CriOS|Chrome\//.test(ua)
      ? "Chrome"
      : /FxiOS|Firefox\//.test(ua)
        ? "Firefox"
        : /Safari\//.test(ua)
          ? "Safari"
          : "";
  return browser ? `${browser} on ${os}` : os;
}

function when(iso: string): string {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return `${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
