"use client";

import { motion, useReducedMotion } from "motion/react";
import Link from "next/link";

export type Tab = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  current: boolean;
  onClick?: (event: React.MouseEvent) => void;
};

/** Phone-only tab bar fixed to the bottom, clear of the home indicator. The capsule springs to the tapped tab. */
export function TabBar({ tabs, id, label }: { tabs: Tab[]; id: string; label: string }) {
  const reduced = useReducedMotion();
  return (
    <nav
      aria-label={label}
      className="glass-bar fixed inset-x-0 bottom-0 z-[300] md:hidden"
      style={{ paddingBottom: "var(--safe-bottom)", boxShadow: "inset 0 1px 0 var(--sig-rule-strong)" }}
    >
      <ul className="mx-auto flex h-[var(--tabbar-h)] max-w-lg items-stretch px-2">
        {tabs.map((tab) => (
          <li key={tab.href} className="flex-1">
            <Link
              href={tab.href}
              onClick={tab.onClick}
              aria-current={tab.current ? "page" : undefined}
              className={`relative flex h-full flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors ${
                tab.current ? "text-ink" : "text-muted"
              }`}
            >
              {tab.current && (
                <motion.span
                  layoutId={`${id}-capsule`}
                  className="absolute inset-x-2 inset-y-1.5 -z-10 rounded-[16px] bg-ink/[0.08] shadow-[inset_0_0_0_1px_var(--sig-rule-strong)]"
                  transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 520, damping: 38 }}
                />
              )}
              <Icon name={tab.icon} solid={tab.current} />
              <span>{tab.label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const ICONS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  people:
    "M16 19v-1.5a3.5 3.5 0 0 0-3.5-3.5h-5A3.5 3.5 0 0 0 4 17.5V19M10 10.5a3.25 3.25 0 1 0 0-6.5 3.25 3.25 0 0 0 0 6.5M20 19v-1.5a3.5 3.5 0 0 0-2.6-3.4M15.5 4.2a3.25 3.25 0 0 1 0 6.1",
  add: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 8v8M8 12h8",
  shield: "M12 3 5 6v5.5c0 4.3 3 8 7 9.5 4-1.5 7-5.2 7-9.5V6zM9 12l2 2 4-4",
  menu: "M12 12a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5M5 20.5a7 7 0 0 1 14 0",
  heart: "M12 20s-7.5-4.6-7.5-10A4.5 4.5 0 0 1 12 7.4 4.5 4.5 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10",
  steps: "M5 6h14M5 12h14M5 18h9",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9.5h-13z",
  start: "M5 12h13M13 6l6 6-6 6",
  tag: "M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1a1 1 0 0 1 .7.3l7.4 7.4a1 1 0 0 1 0 1.4l-8.1 8.1a1 1 0 0 1-1.4 0l-7.4-7.4a1 1 0 0 1-.3-.7M8 8h.01",
} as const;

function Icon({ name, solid }: { name: keyof typeof ICONS; solid: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className="h-6 w-6"
      fill="none"
      stroke="currentColor"
      strokeWidth={solid ? 2.2 : 1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={ICONS[name]} />
    </svg>
  );
}
