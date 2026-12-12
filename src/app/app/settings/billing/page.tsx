"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useShell } from "@/components/AppShell";
import { Notice, SettingsPage } from "@/components/Settings";
import { track } from "@/lib/analytics";
import { creditsText, dollars, planLabel, stamp } from "@/lib/format";
import type { CreditEntry, PlanOffer } from "@/lib/types";

export default function BillingSettings() {
  return (
    <Suspense>
      <Billing />
    </Suspense>
  );
}

const KIND_TEXT: Record<CreditEntry["kind"], string> = {
  trial: "Free trial",
  admin: "From CheckIn Call",
  call: "Answered call",
  text: "Text alert",
  purchase: "Added calls",
  period: "Monthly plan",
  cancel: "Plan ended",
  refund: "Refund",
  dispute: "Card dispute",
};

function Billing() {
  const { user, credits, refreshCredits } = useShell();
  const subscribed = useSearchParams().get("subscribed") === "1";
  const [waiting, setWaiting] = useState<"no" | "yes" | "added" | "slow">(subscribed ? "yes" : "no");

  useEffect(() => {
    if (!subscribed) return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      const now = await refreshCredits();
      if (!now) return;
      if (now.plan.status === "active") {
        track("Subscription activated", {
          plan: now.plan.id,
          ...(now.settings.plans.find((p) => p.id === now.plan.id)
            ? { revenue: (now.settings.plans.find((p) => p.id === now.plan.id)?.price_cents ?? 0) / 100, currency: "USD" }
            : {}),
        });
        setWaiting("added");
        clearInterval(timer);
      } else if (tries >= 20) {
        setWaiting("slow");
        clearInterval(timer);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [subscribed, refreshCredits]);

  if (!credits) {
    return (
      <SettingsPage title="Plan">
        <div
          className="h-40 animate-pulse rounded-[var(--radius-card)] bg-sunken"
          aria-busy="true"
          aria-label="Loading"
        />
      </SettingsPage>
    );
  }

  const { balance, available, settings, history, plan, can_call } = credits;
  const low = can_call && balance <= 1;
  const buyUrl = (offer: PlanOffer) =>
    offer.url
      ? `${offer.url}?client_reference_id=${encodeURIComponent(user.id)}&prefilled_email=${encodeURIComponent(user.email)}`
      : null;
  const ends = plan.period_end
    ? new Date(plan.period_end).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : null;

  return (
    <SettingsPage
      title="Plan"
      intro="Sign up and you get one month free with one call a week. Then pick a monthly plan. Missed calls never count."
    >
      {waiting === "yes" && <Notice tone="ok">Payment received. Turning on your plan…</Notice>}
      {waiting === "added" && <Notice tone="ok">Your plan is on. Thank you.</Notice>}
      {waiting === "slow" && (
        <Notice tone="ok">
          Your payment went through. The plan can take a few minutes to show. If it doesn’t, email checkin@dankore.com
          and we’ll fix it by hand.
        </Notice>
      )}

      <div className="space-y-7">
        <section className="card flex flex-wrap items-end justify-between gap-4 p-6" aria-label="Current plan">
          <div>
            <p className="text-sm font-semibold text-muted">Current plan</p>
            <p className={`font-display text-4xl font-medium ${!can_call ? "text-urgent" : ""}`}>
              {planLabel(plan.id)}
            </p>
            <p className="mt-1 text-ink-2">
              {!can_call
                ? plan.status === "trialing" || plan.status === "expired"
                  ? "Your free trial has no calls left, or it ended. Pick a plan below to keep calling."
                  : "Calls are paused until you pick a plan."
                : `${creditsText(balance)} left this period${ends ? ` · renews or ends ${ends}` : ""}`}
            </p>
            {available < balance && balance > 0 && (
              <p className="mt-1 text-sm text-muted">One call is set aside for a check-in happening right now.</p>
            )}
          </div>
          {low && <span className="rounded-full bg-warm-soft px-3 py-1 text-sm font-semibold">Running low</span>}
        </section>

        <section aria-label="Monthly plans">
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Monthly plans</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {settings.plans.map((offer) => {
              const url = buyUrl(offer);
              const current = plan.status === "active" && plan.id === offer.id;
              const popular = offer.id === "regular";
              return (
                <div
                  key={offer.id}
                  className={`card flex flex-col p-5 ${popular ? "ring-2 ring-[var(--sig-rule-strong)]" : ""}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">{offer.name}</p>
                    {popular && <span className="text-xs font-semibold text-muted">Popular</span>}
                  </div>
                  <p className="mt-3 font-display text-4xl font-medium tabular-nums">{dollars(offer.price_cents)}</p>
                  <p className="text-sm text-muted">per month</p>
                  <p className="mt-3 text-ink-2">{offer.calls} answered calls</p>
                  <p className="text-sm text-muted">
                    {offer.id === "weekly"
                      ? "About 1 a week"
                      : offer.id === "regular"
                        ? "About 3 a week"
                        : offer.id === "daily"
                          ? "About 1 a day"
                          : "About 2 a day"}
                  </p>
                  {current ? (
                    <button className="btn-ghost mt-4 w-full" disabled>
                      Current plan
                    </button>
                  ) : url ? (
                    <a
                      href={url}
                      className={`${popular ? "btn-primary" : "btn-ghost"} mt-4 w-full`}
                      data-umami-event="Subscribe clicked"
                      data-umami-event-plan={offer.id}
                    >
                      {plan.status === "active" ? "Switch" : "Subscribe"}
                    </a>
                  ) : (
                    <button className="btn-ghost mt-4 w-full" disabled>
                      Opening soon
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <p className="mt-2 px-1 text-sm text-muted">
            Paid monthly by card through Stripe. Cancel anytime by emailing{" "}
            <a className="underline" href="mailto:checkin@dankore.com">
              checkin@dankore.com
            </a>
            . Unused calls do not roll over.
          </p>
        </section>

        <div className="grid items-start gap-7 lg:grid-cols-2">
          <section aria-label="History">
            <h2 className="mb-2 px-1 text-sm font-semibold text-muted">History</h2>
            {history.length === 0 ? (
              <p className="card p-5 text-muted">Nothing yet.</p>
            ) : (
              <ul className="card divide-y divide-line">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-4 px-5 py-3.5">
                    <div className="min-w-0">
                      <p className="font-semibold">{KIND_TEXT[h.kind] ?? h.kind}</p>
                      <p className="truncate text-sm text-muted">
                        {[
                          h.note && h.note !== KIND_TEXT[h.kind] ? h.note : null,
                          h.amount_cents ? dollars(h.amount_cents) : null,
                          stamp(h.created_at),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 font-semibold tabular-nums ${h.delta > 0 ? "text-ok" : h.delta < 0 ? "" : "text-muted"}`}
                    >
                      {h.delta > 0 ? "+" : ""}
                      {h.delta}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <aside className="card space-y-4 p-6">
            <h2 className="text-lg font-semibold">How plans work</h2>
            <ul className="space-y-3 text-[15px] text-ink-2">
              <li>
                New accounts get {settings.trial_days} days free with {creditsText(settings.trial_credits)} (one a
                week). No card needed.
              </li>
              <li>Only answered check-ins count. Missed, declined and failed calls are free.</li>
              <li>Calls stop around {settings.max_call_minutes} minutes so a long chat doesn’t burn the month.</li>
              <li>When the month’s calls are used, schedules pause and we email you. Nothing is lost.</li>
              <li>Text alerts are included. Emails always arrive.</li>
            </ul>
          </aside>
        </div>
      </div>
    </SettingsPage>
  );
}
