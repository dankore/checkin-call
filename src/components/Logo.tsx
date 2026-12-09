import Link from "next/link";
import { useId } from "react";

/** The CheckIn Call mark: a handset and a check on a platinum tile, standing on Kado laterite. */
export function Mark({ className = "h-9 w-9" }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f5f8fb" />
          <stop offset="0.3" stopColor="#c4ccd6" />
          <stop offset="0.52" stopColor="#e9eef4" />
          <stop offset="0.78" stopColor="#a9b4c0" />
          <stop offset="1" stopColor="#dae0e8" />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9502e" />
          <stop offset="1" stopColor="#652c19" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect width="120" height="120" rx="34" />
        </clipPath>
      </defs>
      <g clipPath={`url(#${id}c)`}>
        <rect width="120" height="120" fill={`url(#${id}s)`} />
        <rect y="90" width="120" height="30" fill={`url(#${id}g)`} />
        <rect y="89" width="120" height="2" fill="#9a7048" />
      </g>
      <g transform="translate(26 14) scale(2.7)" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path
          d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"
          stroke="#1e1b19"
          strokeWidth="2"
        />
        <path d="m14.2 6.6 2 2 4-4.1" stroke="#9f681c" strokeWidth="2.3" />
      </g>
    </svg>
  );
}

/** `compact` shows only the mark (the phone bars); the name stays for screen readers. */
export function Logo({
  href = "/",
  tone = "ink",
  compact = false,
}: {
  href?: string;
  tone?: "ink" | "light";
  compact?: boolean;
}) {
  return (
    <Link
      href={href}
      className={`flex items-center gap-3 font-display text-[1.6rem] font-medium tracking-[-0.01em] ${
        tone === "light" ? "text-silver-50" : "text-ink"
      }`}
    >
      <Mark />
      <span className={compact ? "sr-only" : undefined}>CheckIn Call</span>
    </Link>
  );
}
