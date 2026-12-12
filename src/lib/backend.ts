"use client";

import { createClient } from "@aws-amplifygen3/backend-client-js";
import { useCallback, useEffect, useState } from "react";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: ReturnType<typeof createClient<any>> | undefined;

/** Browser-only client: call it from effects and event handlers, never while rendering on the server. */
export function backend() {
  if (!client) {
    client = createClient(process.env.AMPLIFY_BACKEND_URL!, process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY!);
  }
  return client;
}

export type SessionUser = { id: string; email: string; name?: string | null; image?: string | null };

// The last session this tab saw, so moving between pages after sign-in never shows a signed-out frame.
let known: { user: SessionUser | null } | undefined;

export function rememberUser(user: SessionUser | null) {
  known = { user };
}

export function useSession() {
  const [state, setState] = useState<{ loading: boolean; user: SessionUser | null }>(() =>
    known ? { loading: false, user: known.user } : { loading: true, user: null },
  );

  useEffect(() => {
    let alive = true;
    backend()
      .auth.getSession()
      .then(({ data }) => {
        const user = (data.session?.user as SessionUser) ?? null;
        rememberUser(user);
        if (alive) setState({ loading: false, user });
      })
      .catch(() => alive && setState({ loading: false, user: null }));
    return () => {
      alive = false;
    };
  }, []);

  const update = useCallback((patch: Partial<SessionUser>) => {
    setState((s) => {
      if (!s.user) return s;
      const user = { ...s.user, ...patch };
      rememberUser(user);
      return { ...s, user };
    });
  }, []);

  const rename = useCallback((name: string) => update({ name }), [update]);

  return { ...state, rename, update };
}

const adminChecks = new Map<string, Promise<boolean>>();

/** Whether an account is an admin, asked once per tab. */
export function isAdmin(userId: string): Promise<boolean> {
  let check = adminChecks.get(userId);
  if (!check) {
    check = new Promise<boolean>((resolve) => {
      backend()
        .rpc("is_admin")
        .then(
          ({ data, error }) => {
            if (error) adminChecks.delete(userId);
            resolve(data === true);
          },
          () => {
            adminChecks.delete(userId);
            resolve(false);
          },
        );
    });
    adminChecks.set(userId, check);
  }
  return check;
}

/** Where a signed-in account starts: admins in the admin workspace, everyone else in their check-ins. */
export async function homeFor(user: SessionUser): Promise<string> {
  if (await isAdmin(user.id)) return "/admin";
  return user.name ? "/app" : "/app/welcome";
}

/** The circle shown for an account: the first letter of the name, or of the email. */
export function initialOf(user: SessionUser): string {
  return (user.name || user.email).trim().charAt(0).toUpperCase();
}

const FRIENDLY: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: "That email and password don't match.",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "There's already an account with that email. Sign in instead.",
  USER_ALREADY_EXISTS: "There's already an account with that email. Sign in instead.",
  PASSWORD_TOO_SHORT: "Use at least 8 characters for your password.",
  INVALID_EMAIL: "That email address doesn't look right.",
  INVALID_OTP: "That code isn't right. Check the email and try again.",
  USER_ALREADY_EXISTS_WITH_THIS_EMAIL: "Another account already uses that email.",
  SESSION_EXPIRED: "For your safety, sign in again before changing this.",
  SOCIAL_ACCOUNT_ALREADY_LINKED: "That Google account is already linked to another CheckIn Call account.",
  OTP_EXPIRED: "That code has expired. Send a new one.",
  TOO_MANY_ATTEMPTS: "Too many wrong codes. Send a new one.",
  over_request_rate_limit: "Too many tries. Wait a minute and try again.",
  "42501": "You don't have permission to do that.",
};

const CHECKS: Record<string, string> = {
  people_name_check: "Use a plain name, up to 60 characters, without links or email addresses.",
  people_from_name_check: "Use a plain name, up to 60 characters, without links or email addresses.",
  people_questions_check: "Each question needs 1 to 200 characters, without links.",
  people_alert_emails_check: "Add 1 to 3 different, valid email addresses for alerts.",
  people_timezone_check: "Pick a time zone from the list.",
  people_phone_check: "We can't call that number. Premium-rate, personal and Caribbean numbers aren't supported.",
  text_settings_phone_check: "We can't text that number. Use a mobile number from the list of countries.",
};

const TEXTS: [string, string][] = [
  ["texts are not available", "Texts to that country are coming soon."],
  ["add credits before turning on texts", "Confirm your plan first, then try texts again."],
  ["too many codes today", "That's too many codes for today. Try again tomorrow."],
  ["confirm your number first", "Confirm your number with the code first."],
];

export function friendlyError(error: { code?: string; message?: string } | null | undefined): string {
  if (!error) return "";
  if (error.message?.includes("100 people")) return "An account can have up to 100 people.";
  if (error.message?.includes("20 test calls")) return "That's 20 Call now calls today. Scheduled calls still go out as planned.";
  if (error.message?.includes("call to this person is in progress"))
    return "A call to this person is happening now. Try again when it ends.";
  const text = TEXTS.find(([needle]) => error.message?.includes(needle));
  if (text) return text[1];
  const check = error.message?.match(/check constraint "(\w+_check)"/)?.[1];
  if (check && CHECKS[check]) return CHECKS[check];
  if (error.code && FRIENDLY[error.code]) return FRIENDLY[error.code];
  return "Something went wrong. Please try again.";
}
