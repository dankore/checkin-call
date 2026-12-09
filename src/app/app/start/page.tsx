"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useUser } from "@/components/AppShell";
import { homeFor } from "@/lib/backend";

/** Where sign-in lands: sends admins to the admin workspace and everyone else to their check-ins. */
export default function StartPage() {
  const router = useRouter();
  const user = useUser();

  useEffect(() => {
    let alive = true;
    homeFor(user).then((home) => alive && router.replace(home));
    return () => {
      alive = false;
    };
  }, [user, router]);

  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-10 w-56 animate-pulse rounded-xl bg-sunken" />
      <div className="h-28 animate-pulse rounded-[var(--radius-card)] bg-sunken" />
      <div className="h-28 animate-pulse rounded-[var(--radius-card)] bg-sunken" />
    </div>
  );
}
