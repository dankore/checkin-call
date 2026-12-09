import Link from "next/link";

/** One settings screen: a back link to the list, a title, and grouped sections. */
export function SettingsPage({ title, intro, children }: { title: string; intro?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <div>
        <Link href="/app/settings" className="btn-quiet text-sm lg:hidden">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
            <path d="m15 6-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Settings
        </Link>
        <h1 className="mt-3 font-display text-4xl font-medium tracking-[-0.012em] lg:mt-0">{title}</h1>
        {intro && <p className="mt-2 text-ink-2">{intro}</p>}
      </div>
      {children}
    </div>
  );
}

export function SettingsGroup({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      {title && <h2 className="mb-2 px-1 text-sm font-semibold text-muted">{title}</h2>}
      <div className="card divide-y divide-line">{children}</div>
      {footer && <p className="mt-2 px-1 text-sm text-muted">{footer}</p>}
    </section>
  );
}

export function SettingsLink({
  href,
  title,
  body,
  danger = false,
  external = false,
}: {
  href: string;
  title: string;
  body?: string;
  danger?: boolean;
  external?: boolean;
}) {
  const inner = (
    <>
      <span className="min-w-0">
        <span className={`block font-semibold ${danger ? "text-urgent" : ""}`}>{title}</span>
        {body && <span className="block truncate text-sm text-muted">{body}</span>}
      </span>
      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="m9 6 6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </>
  );
  const className = "flex items-center justify-between gap-4 px-5 py-4 transition hover:bg-sunken/60";
  return external ? (
    <a href={href} className={className}>
      {inner}
    </a>
  ) : (
    <Link href={href} className={className}>
      {inner}
    </Link>
  );
}

export function SettingsRow({ title, body, children }: { title: string; body?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-5 py-4">
      <div className="min-w-0">
        <p className="font-semibold">{title}</p>
        {body && <div className="text-sm text-muted">{body}</div>}
      </div>
      {children}
    </div>
  );
}

export function Notice({ tone = "error", children }: { tone?: "error" | "ok"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl px-3 py-2 text-sm ${tone === "error" ? "bg-urgent-soft text-urgent" : "bg-sunken text-ink"}`}
    >
      {children}
    </p>
  );
}
