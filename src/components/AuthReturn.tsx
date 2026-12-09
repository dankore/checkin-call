"use client";

import { useEffect } from "react";
import { backend } from "@/lib/backend";

/**
 * Google sign-in lands on the site root with a one-time code; creating the client redeems it and goes on.
 * The head script marks the page first, so the signed-out landing page never flashes behind it.
 */
export function AuthReturn() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has("amplifygen3_code") && !params.has("amplifygen3_resume")) return;
    backend();
    // If the code can't be redeemed, show the page again rather than spinning forever.
    const giveUp = setTimeout(() => delete document.documentElement.dataset.authReturn, 15000);
    return () => clearTimeout(giveUp);
  }, []);

  return (
    <div className="auth-return-screen" role="status" aria-live="polite">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icons/app.svg" alt="" className="h-14 w-14 animate-pulse" />
      <p className="mt-5 font-display text-2xl font-medium">Signing you in…</p>
    </div>
  );
}
