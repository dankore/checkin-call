"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { useSession } from "@/lib/backend";
import { Avatar } from "./AccountMenu";

/** The right end of the site bar: sign-in links for visitors, the way back into the app for members. */
export function NavAccount({ compact = false }: { compact?: boolean }) {
  const { user } = useSession();

  if (user) {
    return (
      <Link href="/app/start" className="flex items-center gap-2.5" aria-label="Open the app">
        {!compact && <span className="btn-primary">Open app</span>}
        <Avatar user={user} size="sm" />
      </Link>
    );
  }

  if (compact) {
    return (
      <Link href="/login" className="btn-quiet px-2 text-sm">
        Sign in
      </Link>
    );
  }
  return (
    <>
      <Link href="/login" className="btn-quiet hidden px-2 sm:inline-flex">
        Sign in
      </Link>
      <Link href="/signup" className="btn-primary" data-umami-event="Try free clicked" data-umami-event-where="header">
        Try free
      </Link>
    </>
  );
}

function DeletedNoticeInner() {
  const params = useSearchParams();
  if (!params.has("deleted")) return null;
  return (
    <div role="status" className="fixed inset-x-4 top-[calc(var(--safe-top)+4.5rem)] z-[350] mx-auto max-w-md md:top-24">
      <p className="card px-5 py-4 text-center font-semibold">Your account is deleted. Thank you for trying CheckIn Call.</p>
    </div>
  );
}

export function DeletedNotice() {
  return (
    <Suspense>
      <DeletedNoticeInner />
    </Suspense>
  );
}
