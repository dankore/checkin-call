"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { useShell } from "@/components/AppShell";
import { Notice, SettingsPage } from "@/components/Settings";
import { track } from "@/lib/analytics";
import { callsLeft, creditsText, dollars, stamp } from "@/lib/format";
import type { CreditEntry, CreditPack } from "@/lib/types";

export default function CreditsSettings() {
  return (
    <Suspense>
      <Credits />
    </Suspense>
  );
}

const KIND_TEXT: Record<CreditEntry["kind"], string> = {
  trial: "Free trial",
  admin: "From CheckIn Call",
  call: "Answered call",
  text: "Text alert",
  purchase: "Bought credits",
  refund: "Refund",
  dispute: "Card dispute",
};

function Credits() {
  const { user, credits, refreshCredits } = useShell();
  const paid = useSearchParams().get("paid") === "1";
  const [waiting, setWaiting] = useState<"no" | "yes" | "added" | "slow">(paid ? "yes" : "no");

  useEffect(() => {
    if (!paid) return;
    let tries = 0;
    const timer = setInterval(async () => {
      tries += 1;
      const now = await refreshCredits();
      if (!now) return;
      const purchases = now.history.filter(
        (h) => h.kind === "purchase" && Date.now() - new Date(h.created_at).getTime() < 15 * 60_000,
      );
      if (purchases.length > 0) {
        const pack = now.settings.packs.find((p) => p.credits === purchases[0].delta);
        track("Credits purchased", {
          credits: purchases[0].delta,
          ...(pack ? { revenue: pack.price_cents / 100, currency: "USD" } : {}),
        });
        setWaiting("added");
        clearInterval(timer);
      } else if (tries >= 20) {
        setWaiting("slow");
        clearInterval(timer);
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [paid, refreshCredits]);

  if (!credits) {
    return (
      <SettingsPage title="Credits">
        <div
          className="h-40 animate-pulse rounded-[var(--radius-card)] bg-sunken"
          aria-busy="true"
          aria-label="Loading"
        />
      </SettingsPage>
    );
  }

  const { balance, available, settings, history } = credits;
  const low = balance < 3;
  const buyUrl = (pack: CreditPack) =>
    pack.url
      ? `${pack.url}?client_reference_id=${encodeURIComponent(user.id)}&prefilled_email=${encodeURIComponent(user.email)}`
      : null;

  return (
    <SettingsPage title="Credits" intro="Calls use credits only when someone answers. Credits never expire.">
      {waiting === "yes" && <Notice tone="ok">Payment received. Adding your credits…</Notice>}
      {waiting === "added" && <Notice tone="ok">Your credits are in. Thank you.</Notice>}
      {waiting === "slow" && (
        <Notice tone="ok">
          Your payment went through. Credits can take a few minutes to show. If they don’t, email checkin@dankore.com
          and we’ll add them by hand.
        </Notice>
      )}

      <div className="space-y-7">
        <section className="card flex flex-wrap items-end justify-between gap-4 p-6" aria-label="Balance">
          <div>
            <p className="text-sm font-semibold text-muted">Balance</p>
            <p className={`font-display text-5xl font-medium tabular-nums ${balance <= 0 ? "text-urgent" : ""}`}>
              {balance.toLocaleString("en-US")}
            </p>
            <p className="mt-1 text-ink-2">
              {balance <= 0
                ? "Out of credits. Scheduled calls are paused until you add more."
                : `About ${callsLeft(balance)} check-in ${callsLeft(balance) === 1 ? "call" : "calls"} left.`}
            </p>
            {available < balance && balance > 0 && (
              <p className="mt-1 text-sm text-muted">Some credits are set aside for a call happening right now.</p>
            )}
          </div>
          {low && balance > 0 && (
            <span className="rounded-full bg-warm-soft px-3 py-1 text-sm font-semibold">Running low</span>
          )}
        </section>

        <section aria-label="Add credits">
          <h2 className="mb-2 px-1 text-sm font-semibold text-muted">Add credits</h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {settings.packs.map((pack, i) => {
              const url = buyUrl(pack);
              return (
                <div
                  key={pack.id}
                  className={`card flex flex-col p-5 ${i === 1 ? "ring-2 ring-[var(--sig-rule-strong)]" : ""}`}
                >
                  <p className="font-display text-3xl font-medium tabular-nums">{pack.credits}</p>
                  <p className="text-sm text-muted">credits, about {callsLeft(pack.credits)} calls</p>
                  <p className="mt-4 text-lg font-semibold">{dollars(pack.price_cents)}</p>
                  {url ? (
                    <a
                      href={url}
                      className={`${i === 1 ? "btn-primary" : "btn-ghost"} mt-4 w-full`}
                      data-umami-event="Buy credits clicked"
                      data-umami-event-credits={pack.credits}
                      data-umami-event-balance={balance}
                    >
                      Buy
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
            Paid securely by card through Stripe. You get a receipt by email. One-time payments, never a subscription.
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
                      <p className="font-semibold">{KIND_TEXT[h.kind]}</p>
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
            <h2 className="text-lg font-semibold">How credits work</h2>
            <ul className="space-y-3 text-[15px] text-ink-2">
              <li>One credit is one answered minute to a US, Canada or UK number. Nigeria uses 8 credits a minute.</li>
              <li>A typical check-in takes 2 to 3 minutes. Calls stop at {settings.max_call_minutes} minutes.</li>
              <li>Missed, declined and failed calls are free.</li>
              <li>
                Schedule as many people and times as you like. When credits run out, calls pause and we email you.
                Nothing is lost.
              </li>
              <li>Credits never expire. New accounts start with {creditsText(settings.trial_credits)} free.</li>
              <li>
                Changed your mind? Unused credits bought in the last 30 days can be refunded. Email{" "}
                <a className="underline" href="mailto:checkin@dankore.com">
                  checkin@dankore.com
                </a>
                .
              </li>
            </ul>
          </aside>
        </div>
      </div>
    </SettingsPage>
  );
}
