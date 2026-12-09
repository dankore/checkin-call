"use client";

import { useEffect, useState } from "react";
import { isAdmin } from "@/lib/backend";
import { useUser } from "./AppShell";

/** Renders its children only for admins; everyone else sees a short notice. */
export function AdminGate({ children }: { children: React.ReactNode }) {
  const user = useUser();
  const [allowed, setAllowed] = useState<boolean | null>(null);

  useEffect(() => {
    let alive = true;
    isAdmin(user.id).then((yes) => alive && setAllowed(yes));
    return () => {
      alive = false;
    };
  }, [user.id]);

  if (allowed === null) {
    return (
      <div className="space-y-4" aria-busy="true" aria-label="Loading">
        <div className="h-10 w-72 animate-pulse rounded-xl bg-sunken" />
        <div className="h-64 animate-pulse rounded-[var(--radius-card)] bg-sunken" />
      </div>
    );
  }
  if (!allowed) {
    return (
      <div className="card p-8">
        <h1 className="font-display text-3xl font-medium">Admins only</h1>
        <p className="mt-2 text-ink-2">This page is for the people who run CheckIn Call.</p>
      </div>
    );
  }
  return <>{children}</>;
}

export function AdminHeading({ title, back, children }: { title: string; back?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {back ?? <p className="text-sm font-semibold text-muted">Admin</p>}
        <h1 className="font-display text-4xl font-medium tracking-[-0.012em] break-words">{title}</h1>
      </div>
      {children && <div className="flex flex-wrap gap-3">{children}</div>}
    </div>
  );
}
