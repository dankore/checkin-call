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
        <article className="mx-auto max-w-2xl">
          <h1 className="font-display text-4xl font-medium sm:text-5xl">{title}</h1>
          <p className="mt-3 text-sm text-muted">Last updated {updated}</p>
          <div className="mt-10 space-y-8 text-ink-2">{children}</div>
        </article>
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
