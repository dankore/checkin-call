import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight text-ink">
      <span className="grid h-9 w-9 place-items-center rounded-full bg-brand text-white">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
          <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />
          <path d="m14.5 6.5 1.8 1.8 3.7-3.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
      CheckIn Call
    </Link>
  );
}
