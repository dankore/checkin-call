<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Layout rules (from Dankore, the owner)

- Every page's content is as wide as the header. Pages sit inside the `shell` container
  (AppShell, SiteChrome, LegalPage) and must not narrow themselves with `mx-auto max-w-*`
  wrappers. Settings, forms, admin pages and legal pages all follow this.
- When a page has little content, fill the width on large screens (`lg:`) with a second
  column of related things (a side list, a summary card, next steps, contact info), the way
  `src/app/app/settings/layout.tsx`, `src/app/app/welcome/page.tsx`, `src/components/LegalPage.tsx`
  and `src/app/admin/accounts/[id]/page.tsx` do. On phones it stacks to one column.
- Keeping a line of text readable is fine (`max-w-*` on a single paragraph), but never on the
  page container.

## Admins

- Admins (rows in `public.admins`) land in the admin workspace (`/admin`) after sign-in, everyone
  else in their check-ins. `homeFor()` in `src/lib/backend.ts` decides, and `/app/start` is the
  landing route for Google sign-in and the installed app.
- Admin data comes only through `security definer` functions that check `is_admin()`
  (`admin_overview`, `admin_accounts`, `admin_account`). Never widen row level security on
  `people`, `calls` or `alerts`: the app's own queries rely on it to show only the owner's rows.
- `admin_account` logs every view in `public.admin_views`.
