"use client";

import { useEffect } from "react";
import { backend } from "@/lib/backend";

/** Google sign-in lands on the site root with a one-time code; creating the client redeems it and goes on. */
export function AuthReturn() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("amplifygen3_code") || params.has("amplifygen3_resume")) backend();
  }, []);
  return null;
}
