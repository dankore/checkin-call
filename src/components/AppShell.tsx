"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect } from "react";
import { backend, type SessionUser, useSession } from "@/lib/backend";
import { Logo } from "./Logo";

const UserContext = createContext<SessionUser | null>(null);

export function useUser(): SessionUser {
  const user = useContext(UserContext);
  if (!user) throw new Error("useUser outside AppShell");
  return user;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { user, loading } = useSession();

  useEffect(() => {
    if (!loading && !user) router.replace("/login");
  }, [loading, user, router]);

  async function signOut() {
    await backend().auth.signOut();
    router.replace("/");
  }

  return (
    <div className="flex flex-1 flex-col">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-3.5">
          <Logo href="/app" />
          {user && (
            <div className="flex items-center gap-3 text-sm">
              <span className="hidden text-muted sm:inline">{user.email}</span>
              <button onClick={signOut} className="btn-ghost px-4 py-2">
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8">
        {loading || !user ? (
          <p className="text-muted">Checking sign-in…</p>
        ) : (
          <UserContext.Provider value={user}>{children}</UserContext.Provider>
        )}
      </main>
    </div>
  );
}
