"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { initialOf, type SessionUser } from "@/lib/backend";
import { ModeSwitch } from "./ModeSwitch";

export function Avatar({ user, size = "md" }: { user: SessionUser; size?: "sm" | "md" | "lg" }) {
  const box = { sm: "h-9 w-9 text-base", md: "h-10 w-10 text-lg", lg: "h-14 w-14 text-2xl" }[size];
  if (user.image) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={user.image} alt="" referrerPolicy="no-referrer" className={`${box} shrink-0 rounded-full object-cover`} />;
  }
  return (
    <span className={`seg-on grid ${box} shrink-0 place-items-center rounded-full font-display`} aria-hidden>
      {initialOf(user)}
    </span>
  );
}

/** The account circle at the right of the bar. Opens a short menu; signing out is always last. */
export function AccountMenu({
  user,
  admin,
  credits,
  onSignOut,
  compact = false,
}: {
  user: SessionUser;
  admin: boolean;
  credits?: number;
  onSignOut: () => void;
  compact?: boolean;
}) {
  const pathname = usePathname();
  // Remembers the page it was opened on, so moving to another page closes it.
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const setOpen = (next: boolean | ((was: boolean) => boolean)) =>
    setOpenOn((on) => ((typeof next === "function" ? next(on === pathname) : next) ? pathname : null));
  const root = useRef<HTMLDivElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpenOn(null);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenOn(null);
        root.current?.querySelector<HTMLButtonElement>("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div ref={root} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        aria-label="Your account"
        className="grid place-items-center rounded-full p-0.5 transition hover:shadow-[0_0_0_2px_var(--sig-rule-strong)] focus-visible:shadow-[0_0_0_3px_var(--silver-400)] focus-visible:outline-none"
      >
        <Avatar user={user} size={compact ? "sm" : "md"} />
      </button>

      {open && (
        <div
          id={menuId}
          role="menu"
          aria-label="Your account"
          className="card absolute right-0 top-[calc(100%+0.5rem)] z-[400] w-72 overflow-hidden p-1.5"
        >
          <div className="flex items-center gap-3 px-3 pt-2.5 pb-3">
            <Avatar user={user} />
            <div className="min-w-0">
              {user.name && <p className="truncate font-semibold">{user.name}</p>}
              <p className="truncate text-sm text-muted">{user.email}</p>
            </div>
          </div>
          <Divider />
          {admin && (
            <>
              <Item href="/admin" icon="shield">
                Admin overview
              </Item>
              <Item href="/admin/accounts" icon="people">
                Accounts
              </Item>
              <Divider />
            </>
          )}
          <Item href="/app" icon="people">
            Your check-ins
          </Item>
          <Item href="/app/new" icon="add">
            Add someone
          </Item>
          <Item href="/app/settings/credits" icon="coin">
            <span className="flex-1">Credits</span>
            {credits !== undefined && (
              <span className={`tabular-nums text-sm ${credits <= 0 ? "text-urgent" : "text-muted"}`}>{credits.toLocaleString("en-US")}</span>
            )}
          </Item>
          <Item href="/app/settings" icon="gear">
            Settings
          </Item>
          <Divider />
          <div className="flex items-center justify-between gap-3 px-3 py-1.5">
            <span className="text-sm font-semibold">Appearance</span>
            <ModeSwitch />
          </div>
          <Divider />
          <Item href="/privacy" icon="doc">
            Privacy and terms
          </Item>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSignOut();
            }}
            className="flex w-full items-center gap-3 rounded-[12px] px-3 py-2.5 text-left text-sm font-semibold transition hover:bg-sunken"
          >
            <Glyph name="out" />
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}

function Divider() {
  return <div className="mx-2 my-1 h-px bg-line" role="separator" />;
}

function Item({ href, icon, children }: { href: string; icon: keyof typeof GLYPHS; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      role="menuitem"
      className="flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-sm font-semibold transition hover:bg-sunken"
    >
      <Glyph name={icon} />
      {children}
    </Link>
  );
}

const GLYPHS = {
  people:
    "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5M20 19v-1.5a3.5 3.5 0 0 0-2.6-3.4M15.5 4.2a3.25 3.25 0 0 1 0 6.1",
  add: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 8v8M8 12h8",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1",
  shield: "M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6zM9 12l2 2 4-4",
  coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M14.8 9.2A2.8 2.8 0 0 0 12.3 8h-.8a2.2 2.2 0 0 0 0 4.4h1a2.2 2.2 0 0 1 0 4.4h-.9a2.8 2.8 0 0 1-2.5-1.2M12 6.5V8M12 16.8v1.4",
  doc: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
  out: "M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10",
} as const;

export function Glyph({ name, className = "h-5 w-5 text-ink-2" }: { name: keyof typeof GLYPHS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`shrink-0 ${className}`} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={GLYPHS[name]} />
    </svg>
  );
}
