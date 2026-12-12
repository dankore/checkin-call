"use client";

import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { backend, isAdmin, rememberUser, type SessionUser, useSession } from "@/lib/backend";
import type { Credits } from "@/lib/types";
import { AccountMenu } from "./AccountMenu";
import { Logo } from "./Logo";
import { TabBar, type Tab } from "./TabBar";

type Shell = {
  user: SessionUser;
  admin: boolean;
  /** Null until loaded. */
  credits: Credits | null;
  refreshCredits: () => Promise<Credits | null>;
  signOut: () => Promise<void>;
  rename: (name: string) => void;
  update: (patch: Partial<SessionUser>) => void;
};

const ShellContext = createContext<Shell | null>(null);

function useShellContext(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("used outside AppShell");
  return shell;
}

export function useUser(): SessionUser {
  return useShellContext().user;
}

export function useShell(): Shell {
  return useShellContext();
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { user, loading, rename, update } = useSession();
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    let alive = true;
    isAdmin(user.id).then((yes) => alive && setAdmin(yes));
    return () => {
      alive = false;
    };
  }, [user]);

  const [credits, setCredits] = useState<Credits | null>(null);
  const refreshCredits = useCallback(async () => {
    const db = backend();
    let { data, error } = await db.rpc("my_credits");
    if (error) return null;
    if (!(data as Credits).trial_claimed) {
      const claimed = await db.rpc("claim_trial");
      if (!claimed.error && (claimed.data as number) > 0) ({ data, error } = await db.rpc("my_credits"));
    }
    if (error) return null;
    const raw = data as Credits;
    const normalized: Credits = {
      ...raw,
      can_call: raw.can_call ?? raw.available > 0,
      plan: raw.plan ?? { id: "none", status: "none", calls_included: 0, period_start: null, period_end: null },
      settings: {
        trial_credits: raw.settings?.trial_credits ?? 4,
        trial_days: raw.settings?.trial_days ?? 30,
        max_call_minutes: raw.settings?.max_call_minutes ?? 4,
        cost_cents_per_minute: raw.settings?.cost_cents_per_minute,
        plans: raw.settings?.plans ?? [],
      },
    };
    setCredits(normalized);
    return normalized;
  }, []);
  const userId = user?.id;
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (userId) refreshCredits();
  }, [userId, pathname, refreshCredits]);

  const signOut = useCallback(async () => {
    await backend().auth.signOut();
    rememberUser(null);
    router.replace("/");
  }, [router]);

  const tabs: Tab[] = [
    ...(admin
      ? [
          { href: "/admin", label: "Overview", icon: "shield", current: pathname === "/admin" } as Tab,
          { href: "/admin/accounts", label: "Accounts", icon: "people", current: pathname.startsWith("/admin/accounts") } as Tab,
        ]
      : []),
    {
      href: "/app",
      label: admin ? "Yours" : "Check-ins",
      icon: admin ? "heart" : "people",
      current: pathname === "/app" || pathname.startsWith("/app/p/"),
    },
    ...(admin ? [] : [{ href: "/app/new", label: "Add", icon: "add", current: pathname === "/app/new" } as Tab]),
    { href: "/app/settings", label: "Settings", icon: "menu", current: pathname.startsWith("/app/settings") },
  ];
  const home = admin ? "/admin" : "/app";

  const account = user ? (
    <AccountMenu user={user} admin={admin} credits={credits?.balance} onSignOut={signOut} />
  ) : (
    <span className="h-10 w-10 animate-pulse rounded-full bg-sunken" aria-hidden />
  );

  return (
    <div className="flex flex-1 flex-col" style={{ "--shell-max": "1088px" } as React.CSSProperties}>
      {/* Phone: a thin bar under the status bar. */}
      <header
        className="glass-bar sticky top-0 z-[300] md:hidden"
        style={{ paddingTop: "var(--safe-top)", boxShadow: "inset 0 -1px 0 var(--sig-rule)" }}
      >
        <div className="shell flex h-14 items-center justify-between">
          <Logo href={home} compact />
          {user ? <AccountMenu user={user} admin={admin} credits={credits?.balance} onSignOut={signOut} compact /> : account}
        </div>
      </header>

      {/* Tablet and desktop: the floating glass bar. */}
      <header className="shell sticky top-0 z-[300] hidden pt-4 md:block">
        <div className="glass flex w-full items-center justify-between gap-3 rounded-[var(--radius-card)] px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-6">
            <Logo href={home} />
            {admin && <AdminLinks pathname={pathname} />}
          </div>
          {account}
        </div>
      </header>

      <main className="shell flex-1 pt-6 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+2rem)] md:py-10">
        {loading || !user ? (
          <div className="space-y-4" aria-busy="true" aria-label="Loading">
            <div className="h-10 w-56 animate-pulse rounded-xl bg-sunken" />
            <div className="h-28 animate-pulse rounded-[var(--radius-card)] bg-sunken" />
            <div className="h-28 animate-pulse rounded-[var(--radius-card)] bg-sunken" />
          </div>
        ) : (
          <ShellContext.Provider value={{ user, admin, credits, refreshCredits, signOut, rename, update }}>{children}</ShellContext.Provider>
        )}
      </main>

      {user && <TabBar id="app" label="App" tabs={tabs} />}
    </div>
  );
}

function AdminLinks({ pathname }: { pathname: string }) {
  const links = [
    { href: "/admin", label: "Overview", current: pathname === "/admin" },
    { href: "/admin/accounts", label: "Accounts", current: pathname.startsWith("/admin/accounts") },
    { href: "/app", label: "Your check-ins", current: pathname === "/app" || pathname.startsWith("/app/p/") },
  ];
  return (
    <nav aria-label="Admin" className="flex items-center gap-1 text-sm font-semibold">
      {links.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          aria-current={l.current ? "page" : undefined}
          className={`rounded-full px-3 py-1.5 transition-colors ${l.current ? "bg-ink/[0.08] text-ink" : "text-ink-2 hover:text-ink"}`}
        >
          {l.label}
        </Link>
      ))}
    </nav>
  );
}
