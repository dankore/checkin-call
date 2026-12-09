"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { createContext, useContext, useEffect, useState } from "react";
import { backend, type SessionUser, useSession } from "@/lib/backend";
import { Logo } from "./Logo";
import { ModeSwitch } from "./ModeSwitch";

const UserContext = createContext<SessionUser | null>(null);

export function useUser(): SessionUser {
  const user = useContext(UserContext);
  if (!user) throw new Error("useUser outside AppShell");
  return user;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading } = useSession();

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

  async function signOut() {
    await backend().auth.signOut();
    router.replace("/");
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-[300] px-4 pt-4">
        <div className="glass mx-auto flex w-full max-w-5xl items-center justify-between gap-3 rounded-[var(--radius-card)] px-4 py-2.5">
          <Logo href="/app" />
          {user && (
            <div className="flex items-center gap-3 text-sm">
              {admin && (
                <Link href="/admin" className="btn-quiet">
                  Admin
                </Link>
              )}
              <span className="hidden text-muted lg:inline">{user.email}</span>
              <ModeSwitch className="hidden sm:inline-flex" />
              <button onClick={signOut} className="btn-ghost min-h-10 px-4">
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-10">
        {loading || !user ? (
          <p className="text-muted">Checking sign-in…</p>
        ) : (
          <UserContext.Provider value={user}>{children}</UserContext.Provider>
        )}
      </main>
    </div>
  );
}
