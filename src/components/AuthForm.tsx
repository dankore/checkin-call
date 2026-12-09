"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { backend, friendlyError, useSession } from "@/lib/backend";
import { Drift } from "./landing/Reveal";
import { Logo } from "./Logo";

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const { user, loading } = useSession();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signup = mode === "signup";

  useEffect(() => {
    if (!loading && user) router.replace("/app");
  }, [loading, user, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const auth = backend().auth;
    const result = signup
      ? await auth.signUp.email({ email: email.trim(), password, name: name.trim() })
      : await auth.signIn.email({ email: email.trim(), password });
    setBusy(false);
    if (result.error) {
      setError(friendlyError(result.error));
      return;
    }
    router.replace("/app");
  }

  return (
    <div className="grid flex-1 lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col items-center justify-center px-5 py-12">
      <Logo />
      <form onSubmit={submit} className="card mt-8 w-full max-w-sm space-y-5 p-8">
        <div>
          <h1 className="font-display text-3xl font-medium">{signup ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-1 text-sm text-muted">
            {signup ? "Set up your first check-in in two minutes." : "Sign in to see your check-ins."}
          </p>
        </div>
        {signup && (
          <div>
            <label className="label" htmlFor="name">
              Your name
            </label>
            <input
              id="name"
              className="field"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
              placeholder="Fatima"
            />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            className="field"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
        </div>
        <div>
          <label className="label" htmlFor="password">
            Password
          </label>
          <input
            id="password"
            type="password"
            className="field"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoComplete={signup ? "new-password" : "current-password"}
          />
          {signup && <p className="hint">At least 8 characters.</p>}
        </div>
        {error && (
          <p role="alert" className="rounded-xl bg-urgent-soft px-3 py-2 text-sm text-urgent">
            {error}
          </p>
        )}
        <button className="btn-primary w-full py-3" disabled={busy}>
          {busy ? "One moment…" : signup ? "Create account" : "Sign in"}
        </button>
        <p className="text-center text-sm text-muted">
          {signup ? "Already have an account? " : "New here? "}
          <Link href={signup ? "/login" : "/signup"} className="btn-quiet">
            {signup ? "Sign in" : "Create an account"}
          </Link>
        </p>
      </form>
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
