"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar } from "@/components/AccountMenu";
import { useShell } from "@/components/AppShell";

const LINKS = [
  { href: "/app/settings", label: "All settings" },
  { href: "/app/settings/credits", label: "Credits" },
  { href: "/app/settings/texts", label: "Text alerts" },
  { href: "/app/settings/name", label: "Your name" },
  { href: "/app/settings/email", label: "Email address" },
  { href: "/app/settings/sign-in", label: "Sign-in and devices" },
  { href: "/app/settings/data", label: "Download your data" },
  { href: "/app/settings/delete", label: "Delete account", danger: true },
];

/** Settings pages fill the shell: on wide screens a settings list sits beside the page. */
export default function SettingsLayout({ children }: LayoutProps<"/app/settings">) {
  const pathname = usePathname();
  const { user } = useShell();
  if (pathname === "/app/settings") return children;

  return (
    <div className="grid gap-10 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <aside className="hidden lg:sticky lg:top-28 lg:block lg:self-start">
        <div className="flex items-center gap-3 px-1 pb-5">
          <Avatar user={user} />
          <div className="min-w-0">
            {user.name && <p className="truncate font-semibold">{user.name}</p>}
            <p className="truncate text-sm text-muted">{user.email}</p>
          </div>
        </div>
        <nav aria-label="Settings" className="card p-1.5">
          {LINKS.map((l) => {
            const current = pathname === l.href;
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={current ? "page" : undefined}
                className={`block rounded-xl px-3.5 py-2.5 text-sm font-semibold transition-colors ${
                  current ? "bg-ink/[0.08] text-ink" : l.danger ? "text-urgent hover:bg-sunken/60" : "text-ink-2 hover:bg-sunken/60 hover:text-ink"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
