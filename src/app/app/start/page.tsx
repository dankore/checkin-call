"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useUser } from "@/components/AppShell";
import { GOOGLE_PENDING, track } from "@/lib/analytics";
import { homeFor } from "@/lib/backend";

/** Where sign-in lands: sends admins to the admin workspace and everyone else to their check-ins. */
export default function StartPage() {
  const router = useRouter();
  const user = useUser();

  useEffect(() => {
    let alive = true;
    homeFor(user).then((home) => {
      if (sessionStorage.getItem(GOOGLE_PENDING)) {
        sessionStorage.removeItem(GOOGLE_PENDING);
        track(home === "/app/welcome" ? "Account created" : "Signed in", { method: "google" });
      }
      if (alive) router.replace(home);
    });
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
