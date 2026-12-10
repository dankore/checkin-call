"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GOOGLE_PENDING, track } from "@/lib/analytics";
import { backend, friendlyError, homeFor, rememberUser, type SessionUser, useSession } from "@/lib/backend";
import { Drift } from "./landing/Reveal";
import { Logo } from "./Logo";

const CODE_LENGTH = 6;
const RESEND_AFTER = 30;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const { user, loading } = useSession();
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"" | "sending" | "checking" | "google">("");
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const signup = mode === "signup";

  useEffect(() => {
    if (!loading && user) homeFor(user).then((home) => router.replace(home));
  }, [loading, user, router]);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  async function sendCode() {
    setBusy("sending");
    setError("");
    const result = await backend().auth.emailOtp.sendVerificationOtp({ email: email.trim().toLowerCase() });
    setBusy("");
    if (result.error) {
      setError(friendlyError(result.error));
      return false;
    }
    setWait(RESEND_AFTER);
    track("Code sent", { page: mode });
    return true;
  }

  async function submitEmail(e: React.FormEvent) {
    e.preventDefault();
    if (await sendCode()) {
      setCode("");
      setStep("code");
      setTimeout(() => codeRef.current?.focus(), 50);
    }
  }

  async function verify(otp: string) {
    setBusy("checking");
    setError("");
    const result = await backend().auth.signIn.emailOtp({ email: email.trim().toLowerCase(), otp });
    if (result.error) {
      setBusy("");
      setCode("");
      setError(friendlyError(result.error));
      codeRef.current?.focus();
      track("Code rejected");
      return;
    }
    const { data } = await backend().auth.getSession();
    const signedIn = (data.session?.user as SessionUser | undefined) ?? null;
    rememberUser(signedIn);
    const home = signedIn ? await homeFor(signedIn) : "/app/welcome";
    track(home === "/app/welcome" ? "Account created" : "Signed in", { method: "email" });
    router.replace(home);
  }

  async function google() {
    setBusy("google");
    setError("");
    const result = await backend().auth.signIn.social({
      provider: "google",
      callbackURL: `${window.location.origin}/app/start`,
    });
    if (result.error || !result.data?.url) {
      setBusy("");
      setError(friendlyError(result.error));
      return;
    }
    track("Google sign-in started", { page: mode });
    sessionStorage.setItem(GOOGLE_PENDING, "1");
    window.location.assign(result.data.url);
  }

  function typeCode(value: string) {
    const digits = value.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (digits.length === CODE_LENGTH && !busy) verify(digits);
  }

  return (
    <div className="grid flex-1 lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col items-center justify-center px-5 py-12">
        <Logo />
        {step === "email" ? (
          <form onSubmit={submitEmail} className="card mt-8 w-full max-w-sm space-y-5 p-8">
            <div>
              <h1 className="font-display text-3xl font-medium">{signup ? "Start your free trial" : "Welcome back"}</h1>
              <p className="mt-1 text-sm text-muted">
                {signup ? "3 calls free, no card needed. " : ""}Enter your email and we’ll send you a code.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="email">
                Email
              </label>
              <input
                id="email"
                type="email"
                inputMode="email"
                className="field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoFocus
                autoComplete="email"
                placeholder="you@example.com"
              />
            </div>
            {error && <Alert>{error}</Alert>}
            <button className="btn-primary w-full py-3" disabled={busy !== ""}>
              {busy === "sending" ? "Sending…" : "Email me a code"}
            </button>
            <div className="flex items-center gap-3 text-xs text-muted" aria-hidden>
              <span className="h-px flex-1 bg-line" />
              or
              <span className="h-px flex-1 bg-line" />
            </div>
            <button type="button" className="btn-ghost w-full gap-3 py-3" disabled={busy !== ""} onClick={google}>
              <GoogleMark />
              {busy === "google" ? "Opening Google…" : "Continue with Google"}
            </button>
            <p className="text-center text-xs text-muted">New or returning, it’s the same step.</p>
          </form>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (code.length === CODE_LENGTH) verify(code);
            }}
            className="card mt-8 w-full max-w-sm space-y-5 p-8"
          >
            <div>
              <h1 className="font-display text-3xl font-medium">Check your email</h1>
              <p className="mt-1 text-sm text-muted">
                We sent a {CODE_LENGTH}-digit code to <strong className="break-all text-ink">{email.trim()}</strong>.
                It works for 10 minutes.
              </p>
            </div>
            <div>
              <label className="label" htmlFor="code">
                Code
              </label>
              <input
                id="code"
                ref={codeRef}
                className="field text-center font-mono text-2xl tracking-[0.5em]"
                value={code}
                onChange={(e) => typeCode(e.target.value)}
                required
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                maxLength={CODE_LENGTH}
                placeholder="••••••"
              />
            </div>
            {error && <Alert>{error}</Alert>}
            <button className="btn-primary w-full py-3" disabled={busy !== "" || code.length < CODE_LENGTH}>
              {busy === "checking" ? "Checking…" : "Continue"}
            </button>
            <div className="flex items-center justify-between text-sm">
              <button
                type="button"
                className="btn-quiet"
                onClick={() => {
                  setStep("email");
                  setError("");
                }}
              >
                Use a different email
              </button>
              <button type="button" className="btn-quiet" disabled={busy !== "" || wait > 0} onClick={sendCode}>
                {busy === "sending" ? "Sending…" : wait > 0 ? `Resend in ${wait}s` : "Resend code"}
              </button>
            </div>
          </form>
        )}
      </div>
      <div className="relative hidden p-4 lg:block">
        <Drift
          src={signup ? "/photos/hero-grandma.jpg" : "/photos/family-kitchen.jpg"}
          alt={
            signup
              ? "A grandmother laughing on the phone on her wooden porch in the morning sun"
              : "A mother smiling at her phone over coffee while her child eats breakfast"
          }
          className="h-full min-h-[34rem] rounded-[var(--radius-panel)]"
          strength={20}
          priority
        />
      </div>
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" className="h-5 w-5 shrink-0" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-urgent-soft px-3 py-2 text-sm text-urgent">
      {children}
    </p>
  );
}
