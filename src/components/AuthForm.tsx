"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { backend, friendlyError, useSession } from "@/lib/backend";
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
  const [busy, setBusy] = useState<"" | "sending" | "checking">("");
  const [error, setError] = useState("");
  const [wait, setWait] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);
  const signup = mode === "signup";

  useEffect(() => {
    if (!loading && user) router.replace("/app");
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
      return;
    }
    const { data } = await backend().auth.getSession();
    router.replace(data.session?.user?.name ? "/app" : "/app/welcome");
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
              <h1 className="font-display text-3xl font-medium">{signup ? "Get started" : "Welcome back"}</h1>
              <p className="mt-1 text-sm text-muted">
                Enter your email and we’ll send you a code. No password to remember.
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
              {busy ? "Sending…" : "Email me a code"}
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

function Alert({ children }: { children: React.ReactNode }) {
  return (
    <p role="alert" className="rounded-xl bg-urgent-soft px-3 py-2 text-sm text-urgent">
      {children}
    </p>
  );
}
