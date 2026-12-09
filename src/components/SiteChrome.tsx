import Link from "next/link";
import { Logo, Mark } from "./Logo";
import { LandingTabs } from "./landing/LandingTabs";
import { ModeSwitch } from "./ModeSwitch";

/** Phones: a thin frost bar under the status bar, with tabs at the bottom. Larger screens: a floating glass bar. */
export function SiteNav() {
  return (
    <>
      <header
        className="glass-bar fixed inset-x-0 top-0 z-[300] md:hidden"
        style={{ paddingTop: "var(--safe-top)", boxShadow: "inset 0 -1px 0 var(--sig-rule)" }}
      >
        <div className="shell flex h-14 items-center justify-between gap-2">
          <Logo compact />
          <div className="flex items-center gap-1">
            <ModeSwitch compact />
            <Link href="/login" className="btn-quiet px-2 text-sm">
              Sign in
            </Link>
          </div>
        </div>
      </header>
      <LandingTabs />
      <SiteNavWide />
    </>
  );
}

function SiteNavWide() {
  return (
    <header className="fixed inset-x-0 top-4 z-[300] hidden md:block">
      <div className="shell">
      <nav className="glass flex w-full items-center justify-between gap-4 rounded-[var(--radius-card)] px-4 py-2.5 sm:px-5">
        <Logo />
        <div className="hidden items-center gap-7 text-sm font-semibold text-ink-2 lg:flex">
          <a href="#moments" className="hover:text-ink">
            Who it’s for
          </a>
          <a href="#how" className="hover:text-ink">
            How it works
          </a>
          <a href="#trust" className="hover:text-ink">
            Safety
          </a>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <ModeSwitch className="hidden md:inline-flex" />
          <Link href="/login" className="btn-quiet hidden px-2 sm:inline-flex">
            Sign in
          </Link>
          <Link href="/signup" className="btn-primary">
            Get started
          </Link>
        </div>
      </nav>
      </div>
    </header>
  );
}

/** Laterite ground under the soil veil, with a raw-wood seam on top. */
export function SiteFooter() {
  return (
    <footer
      className="mt-auto text-silver-50"
      style={{
        background: "var(--soil-veil), var(--tex-laterite) center / 520px auto, var(--laterite-600)",
        boxShadow: "inset 0 3px 0 var(--wood-500)",
      }}
    >
      <div className="shell flex flex-wrap items-center justify-between gap-6 pt-10 pb-[calc(var(--tabbar-h)+var(--safe-bottom)+2.5rem)] md:pb-10">
        <div className="flex items-center gap-3">
          <Mark className="h-10 w-10" />
          <div>
            <p className="font-display text-2xl font-medium">CheckIn Call</p>
            <p className="text-sm text-silver-50/80">Made by Dankore in Cedar Rapids, Iowa.</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-6 text-sm font-semibold">
          <Link href="/signup" className="hover:underline">
            Get started
          </Link>
          <Link href="/login" className="hover:underline">
            Sign in
          </Link>
          <Link href="/privacy" className="hover:underline">
            Privacy
          </Link>
          <Link href="/terms" className="hover:underline">
            Terms
          </Link>
          <a href="https://www.dankore.com" className="hover:underline">
            dankore.com
          </a>
        </div>
      </div>
    </footer>
  );
}
