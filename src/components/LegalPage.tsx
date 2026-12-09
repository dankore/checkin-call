import Link from "next/link";
import { Logo } from "./Logo";
import { SiteFooter } from "./SiteChrome";

export function LegalPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-1 flex-col">
      <header className="shell pt-[calc(var(--safe-top)+1.5rem)]">
        <Logo />
      </header>
      <main className="shell flex-1 py-12 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-16">
          <article>
            <h1 className="font-display text-4xl font-medium sm:text-5xl">{title}</h1>
            <p className="mt-3 text-sm text-muted">Last updated {updated}</p>
            <div className="mt-10 space-y-8 text-ink-2">{children}</div>
          </article>
          <aside className="space-y-4 lg:sticky lg:top-8 lg:self-start">
            <div className="card space-y-3 p-6">
              <h2 className="font-semibold">Questions?</h2>
              <p className="text-sm text-ink-2">A person reads every email.</p>
              <a href="mailto:checkin@dankore.com" className="btn-ghost w-full">
                checkin@dankore.com
              </a>
            </div>
            <div className="card divide-y divide-line text-sm font-semibold">
              <Link href="/privacy" className="block px-6 py-3.5 hover:bg-sunken/60">
                Privacy policy
              </Link>
              <Link href="/terms" className="block px-6 py-3.5 hover:bg-sunken/60">
                Terms of service
              </Link>
              <Link href="/app/settings/data" className="block px-6 py-3.5 hover:bg-sunken/60">
                Download your data
              </Link>
              <Link href="/app/settings/delete" className="block px-6 py-3.5 hover:bg-sunken/60">
                Delete your account
              </Link>
            </div>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

export function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-semibold text-ink">{title}</h2>
      {children}
    </section>
  );
}
