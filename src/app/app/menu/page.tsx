"use client";

import Link from "next/link";
import { useShell } from "@/components/AppShell";
import { InstallApp } from "@/components/InstallApp";
import { ModeSwitch } from "@/components/ModeSwitch";

export default function MenuPage() {
  const { user, admin, signOut } = useShell();
  const initial = (user.name || user.email).trim().charAt(0).toUpperCase();

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <h1 className="font-display text-4xl font-medium tracking-[-0.012em]">Menu</h1>

      <section className="card flex items-center gap-4 p-5">
        <span className="seg-on grid h-14 w-14 shrink-0 place-items-center rounded-full font-display text-2xl">
          {initial}
        </span>
        <div className="min-w-0 flex-1">
          {user.name && <p className="truncate text-lg font-semibold">{user.name}</p>}
          <p className="truncate text-ink-2">{user.email}</p>
        </div>
        <Link href="/app/welcome" className="btn-quiet shrink-0 text-sm">
          {user.name ? "Edit name" : "Add your name"}
        </Link>
      </section>

      <section className="card divide-y divide-line">
        <div className="flex items-center justify-between gap-4 px-5 py-4">
          <div>
            <p className="font-semibold">Appearance</p>
            <p className="text-sm text-muted">Day or night. It starts in your phone’s mode.</p>
          </div>
          <ModeSwitch />
        </div>
        <InstallApp />
      </section>

      <section className="card divide-y divide-line">
        <MenuLink href="/app" title="Your check-ins" body="Everyone you call and how they sounded" />
        <MenuLink href="/app/new" title="Add someone" body="Set up a new check-in in two minutes" />
        {admin && <MenuLink href="/admin" title="Admin" body="Usage, countries and the latest calls" />}
        <MenuLink href="/" title="About CheckIn Call" body="How it works and how we keep people safe" />
      </section>

      <button onClick={signOut} className="btn-ghost w-full">
        Sign out
      </button>
    </div>
  );
}

function MenuLink({ href, title, body }: { href: string; title: string; body: string }) {
  return (
    <Link href={href} className="flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-sunken/60">
      <span>
        <span className="block font-semibold">{title}</span>
        <span className="block text-sm text-muted">{body}</span>
      </span>
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </Link>
  );
}
