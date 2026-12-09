"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";
import { useEffect, useState } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: ReturnType<typeof createClient<any>> | undefined;

/** Browser-only client: call it from effects and event handlers, never while rendering on the server. */
export function backend() {
  if (!client) {
    client = createClient(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!);
  }
  return client;
}

export type SessionUser = { id: string; email: string; name?: string | null };

export function useSession() {
  const [state, setState] = useState<{ loading: boolean; user: SessionUser | null }>({
    loading: true,
    user: null,
  });

  useEffect(() => {
    let alive = true;
    backend()
      .auth.getSession()
      .then(({ data }) => {
        if (alive) setState({ loading: false, user: (data.session?.user as SessionUser) ?? null });
      })
      .catch(() => alive && setState({ loading: false, user: null }));
    return () => {
      alive = false;
    };
  }, []);

  return state;
}

const FRIENDLY: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "There's already an account with that email. Sign in instead.",
  USER_ALREADY_EXISTS: "There's already an account with that email. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters for your password.",
  INVALID_EMAIL: "That email address doesn't look right.",
  over_request_rate_limit: "Too many tries. Wait a minute and try again.",
  "42501": "You don't have permission to do that.",
};

export function friendlyError(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return "";
  if (error.message?.includes("5 people")) return "You can add up to 5 people while CheckIn Call is in preview.";
  if (error.message?.includes("5 test calls")) return "That's 5 test calls today. Scheduled calls still go out as planned.";
  if (error.code && FRIENDLY[error.code]) return FRIENDLY[error.code];
  return "Something went wrong. Please try again.";
}
