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

## Plans and billing

- Monthly subscriptions. Every balance change is a row in `credit_ledger`; `credit_balances` is a trigger-kept cache. Never update balances directly.
- 1 credit = 1 answered call. Missed, declined and failed calls are free. `billing_settings.max_call_minutes` soft-stops call length. Texts are free.
- `account_billing` holds plan id, status (`trialing` / `active` / …), period end, and Stripe ids. The worker places a call only when `can_place_call(owner)` is true (active trial/plan, period not ended, at least one call left). Ringing calls hold 1. Sweeps: `charge_uncharged`, `grant_missing_trials`, `expire_stale_trials`.
- Trial: `trial_credits` (default 4) for `trial_days` (default 30), once per account and once per email (`trial_claims`, Gmail dots and +tags ignored). Auto on signup via `claim_trial()` / worker backfill. No card required.
- Adoption-first pricing (Stripe product `CheckIn Call`, `prod_VnRkVcFsBrvllV`): Weekly $1.99 / 5, Regular $3.99 / 14, Daily $5.99 / 32, Family $9.99 / 65. Plans live in `billing_settings.plans` with Payment Link ids. Links get `client_reference_id=<user id>` and `prefilled_email`.
- The `checkin-call-billing` Lambda (infra/billing.sh) verifies the webhook and activates only our subscription links / price ids (`checkout.session.completed`, `invoice.paid` renewals, subscription cancel). Unmatched payments land in `payments_unmatched`.
- Webhook secret: `~/.talkam/checkin-call-stripe-webhook-secret` on the Mac and the Lambda environment. Never commit or print it.
- Rerun `scripts/check-credits.sql` against the local stack after changing any billing function.
