"use client";

import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { backend, type SessionUser, useSession } from "@/lib/backend";
import { Logo } from "./Logo";
import { ModeSwitch } from "./ModeSwitch";
import { TabBar, type Tab } from "./TabBar";

type Shell = { user: SessionUser; admin: boolean; signOut: () => Promise<void>; rename: (name: string) => void };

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
  const { user, loading, rename } = useSession();
  const [admin, setAdmin] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    backend()
      .rpc("is_admin")
      .then(({ data }) => setAdmin(data === true));
  }, [user]);

  const signOut = useCallback(async () => {
    await backend().auth.signOut();
    router.replace("/");
  }, [router]);

  const tabs: Tab[] = [
    {
      href: "/app",
      label: "Check-ins",
      icon: "people",
      current: pathname === "/app" || pathname.startsWith("/app/p/"),
    },
    { href: "/app/new", label: "Add", icon: "add", current: pathname === "/app/new" },
    ...(admin ? [{ href: "/admin", label: "Admin", icon: "shield", current: pathname.startsWith("/admin") } as Tab] : []),
    { href: "/app/menu", label: "Menu", icon: "menu", current: pathname === "/app/menu" },
  ];

  return (
    <div className="flex flex-1 flex-col" style={{ "--shell-max": "1088px" } as React.CSSProperties}>
      {/* Phone: a thin bar under the status bar. */}
      <header
        className="glass-bar sticky top-0 z-[300] md:hidden"
        style={{ paddingTop: "var(--safe-top)", boxShadow: "inset 0 -1px 0 var(--sig-rule)" }}
      >
        <div className="shell flex h-14 items-center justify-between">
          <Logo href="/app" compact />
          <ModeSwitch compact />
        </div>
      </header>

      {/* Tablet and desktop: the floating glass bar. */}
      <header className="shell sticky top-0 z-[300] hidden pt-4 md:block">
        <div className="glass flex w-full items-center justify-between gap-3 rounded-[var(--radius-card)] px-4 py-2.5">
          <Logo href="/app" />
          {user && (
            <div className="flex items-center gap-3 text-sm">
              {admin && (
                <Link href="/admin" className="btn-quiet">
                  Admin
                </Link>
              )}
              <span className="hidden text-muted lg:inline">{user.email}</span>
              <ModeSwitch />
              <button onClick={signOut} className="btn-ghost min-h-10 px-4">
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="shell flex-1 pt-6 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+2rem)] md:py-10">
        {loading || !user ? (
          <p className="text-muted">Checking sign-in…</p>
        ) : (
          <ShellContext.Provider value={{ user, admin, signOut, rename }}>{children}</ShellContext.Provider>
        )}
      </main>

      {user && <TabBar id="app" label="App" tabs={tabs} />}
    </div>
  );
}
