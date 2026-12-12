import Link from "next/link";
import { AuthReturn } from "@/components/AuthReturn";
import { CallScene } from "@/components/landing/CallScene";
import { Montage } from "@/components/landing/Montage";
import { DrawLine, Drift, Reveal } from "@/components/landing/Reveal";
import { DeletedNotice } from "@/components/NavAccount";
import { SiteFooter, SiteNav } from "@/components/SiteChrome";

const MOMENTS = [
  {
    photo: "/photos/student-campus.jpg",
    alt: "A college student laughing on a phone call as he walks across campus in autumn",
    who: "Your son, away at college",
    when: "Mon, Wed, Fri at 7 PM",
    note: "Good mood, midterm Friday. Running low on grocery money.",
  },
  {
    photo: "/photos/recovery-home.jpg",
    alt: "A man resting on a sofa under a blanket, smiling as he talks on the phone",
    who: "Your friend, home after surgery",
    when: "Every morning for two weeks",
    note: "Pain down to 3 out of 10. Took his medicine on time.",
  },
  {
    photo: "/photos/family-kitchen.jpg",
    alt: "A mother smiling at her phone over coffee while her child eats breakfast",
    who: "You, over your morning coffee",
    when: "A minute after they hang up",
    note: "You read how they are, and get on with your day.",
  },
];

const STEPS = [
  ["Set it up once", "Add the person, their number, the days and time, and up to five questions. Or start from a ready-made check-in."],
  ["Their phone rings", "A warm voice calls at the time you chose. They press 1 and just talk. No app. A flip phone works."],
  ["You hear back in a minute", "A short note by email: how they sound, what they said, and anything that needs you."],
];

const TRUST = [
  ["Consent first", "The first call says who set it up and asks them to agree. Pressing 2 stops every call, and you are told."],
  ["Safety words", "A fall, chest pain, trouble breathing or self-harm is marked urgent at once, whatever the summary says."],
  ["Learns their normal", "Each note compares today with their last ten calls, so a quiet change doesn’t slip by."],
  ["Missed means retry", "No answer? It tries again, then tells you. Voicemail never counts as a check-in."],
];

const PLANS = [
  { name: "Free trial", price: "Free", detail: "1 month", calls: "1 call a week", popular: false },
  { name: "Weekly", price: "$1.99", detail: "/ month", calls: "5 answered calls", popular: false },
  { name: "Regular", price: "$3.99", detail: "/ month", calls: "14 answered calls · about 3 a week", popular: true },
  { name: "Daily", price: "$5.99", detail: "/ month", calls: "32 answered calls · about 1 a day", popular: false },
];

const PRICING_FACTS = [
  "Sign up and the free trial starts right away. No card needed.",
  "Only answered check-ins count. Missed and declined calls are free.",
  "Cancel anytime. Family plan ($9.99) covers about two people daily.",
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <AuthReturn />
      <DeletedNotice />
      <SiteNav />

      <main className="flex-1 overflow-x-clip">
        {/* Hero: their lives, not our product. */}
        <section id="top" className="relative overflow-hidden pt-[calc(var(--safe-top)+5.5rem)] md:pt-32">
          <div className="shell grid items-center gap-12 pb-24 lg:grid-cols-[0.92fr_1.08fr] lg:gap-14">
            <Reveal>
              <p className="text-sm font-semibold text-gold-text">Peace of mind, on a schedule</p>
              <h1 className="text-display mt-5">Hear from the people you love. Every day.</h1>
              <p className="text-lead mt-7 max-w-xl text-ink-2">
                We phone the people you worry about, on the days you choose. They talk. A minute later, you know how
                they are.
              </p>
              <div className="mt-9 flex flex-wrap items-center gap-4">
                <Link
                  href="/signup"
                  className="btn-primary min-h-12 px-7 text-[1.0625rem]"
                  data-umami-event="Try free clicked"
                  data-umami-event-where="hero"
                >
                  Try free
                </Link>
                <a href="#how" className="btn-quiet" data-umami-event="See how it works clicked">
                  See how it works
                </a>
              </div>
              <p className="mt-4 text-[0.9375rem] text-muted">Your first 3 calls are free. No card needed.</p>
            </Reveal>

            <Montage className="order-first pb-6 sm:pb-10 lg:order-none" />
          </div>
          <div className="ground h-6" aria-hidden />
        </section>

        {/* Moments */}
        <section id="moments" className="shell scroll-mt-16 py-24 sm:py-36">
          <Reveal className="max-w-2xl">
            <h2 className="text-section">The call is short. The calm lasts all day.</h2>
            <p className="text-lead mt-5 text-ink-2">
              You can’t call everyone you love every day. CheckIn Call can, and it remembers what normal sounds like
              for each of them.
            </p>
          </Reveal>
          <div className="mt-14 grid gap-6 md:grid-cols-3">
            {MOMENTS.map((m, i) => (
              <Reveal key={m.who} delay={i * 0.12}>
                <article className="card overflow-hidden">
                  <Drift src={m.photo} alt={m.alt} className="aspect-[4/3]" strength={18} />
                  <div className="p-6 pb-7">
                    <p className="text-sm font-semibold text-muted">{m.when}</p>
                    <h3 className="mt-1 text-h3 !text-[1.75rem]">{m.who}</h3>
                    <p className="mt-4 rounded-[14px] bg-paper px-4 py-3 text-[0.9375rem] text-ink-2">“{m.note}”</p>
                  </div>
                </article>
              </Reveal>
            ))}
          </div>
        </section>

        {/* One call, start to finish */}
        <section className="shell grid items-center gap-12 pb-24 sm:pb-36 lg:grid-cols-2 lg:gap-20">
          <Reveal>
            <p className="text-sm font-semibold text-gold-text">Listen in</p>
            <h2 className="text-section mt-4">It sounds like a friend checking in.</h2>
            <p className="text-lead mt-5 text-ink-2">
              A warm voice asks your questions, waits while they talk, and answers kindly before the next one. When
              they hang up, you get a short note: how they sounded, what they said, and anything that needs you.
            </p>
          </Reveal>
          <Reveal delay={0.15} className="relative">
            <div className="absolute inset-x-0 -inset-y-6 -z-10 overflow-hidden rounded-[var(--radius-panel)] sm:-inset-y-10 xl:-inset-x-10" aria-hidden>
              <div
                className="h-full w-full scale-110 bg-cover bg-center opacity-70 blur-[2px]"
                style={{ backgroundImage: "url(/photos/hero-grandma.jpg)" }}
              />
            </div>
            <CallScene className="mx-auto max-w-[26rem] py-6 sm:py-10" />
          </Reveal>
        </section>

        {/* How it works */}
        <section id="how" className="scroll-mt-16 border-y border-line bg-card">
          <div className="shell py-24 sm:py-32">
            <Reveal>
              <h2 className="text-section max-w-2xl">Two minutes to set up. Then it just happens.</h2>
            </Reveal>
            <DrawLine className="mt-14 hidden md:block" />
            <ol className="mt-8 grid gap-10 md:grid-cols-3 md:gap-8">
              {STEPS.map(([title, body], i) => (
                <Reveal key={title} delay={0.15 + i * 0.15}>
                  <li>
                    <span className="grid h-11 w-11 place-items-center rounded-[var(--radius-control)] seg-on font-semibold">
                      {i + 1}
                    </span>
                    <h3 className="mt-5 text-xl font-semibold">{title}</h3>
                    <p className="mt-2 text-ink-2">{body}</p>
                  </li>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* Trust, set on raw wood */}
        <section id="trust" className="scroll-mt-16 ground">
          <div className="shell py-24 sm:py-32">
            <Reveal>
              <h2 className="text-section max-w-2xl text-silver-50">Built to be trusted with the people you love.</h2>
            </Reveal>
            <div className="mt-12 grid gap-5 sm:grid-cols-2">
              {TRUST.map(([title, body], i) => (
                <Reveal key={title} delay={i * 0.1}>
                  <div className="glass h-full rounded-[var(--radius-card)] p-7 text-ink">
                    <h3 className="text-xl font-semibold">{title}</h3>
                    <p className="mt-2 text-ink-2">{body}</p>
                  </div>
                </Reveal>
              ))}
            </div>
            <p className="mt-10 max-w-3xl text-[0.9375rem] text-silver-50/85">
              CheckIn Call is not an emergency service. Every call ends with the local emergency number: 911 and 988
              in the US and Canada, 999 in the UK.
            </p>
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="shell scroll-mt-16 py-24 sm:py-36">
          <Reveal className="max-w-2xl">
            <h2 className="text-section">Cheap enough to actually use.</h2>
            <p className="text-lead mt-5 text-ink-2">
              One month free when you sign up. Then a small monthly plan based on how often you want them checked on.
            </p>
          </Reveal>
          <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {PLANS.map((plan, i) => (
              <Reveal key={plan.name} delay={i * 0.08}>
                <div className={`card flex h-full flex-col p-7 ${plan.popular ? "ring-2 ring-[var(--sig-rule-strong)]" : ""}`}>
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="text-lg font-semibold">{plan.name}</h3>
                    {plan.popular && <span className="rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold">Most popular</span>}
                  </div>
                  <p className="mt-4 font-display text-5xl font-medium tabular-nums">{plan.price}</p>
                  <p className="mt-2 text-ink-2">{plan.detail}</p>
                  <p className="text-sm text-muted">{plan.calls}</p>
                  <Link
                    href="/signup"
                    className={`${plan.price === "Free" || plan.popular ? "btn-primary" : "btn-ghost"} mt-7 w-full`}
                    data-umami-event="Try free clicked"
                    data-umami-event-where="pricing"
                    data-umami-event-plan={plan.name}
                  >
                    {plan.price === "Free" ? "Try free" : "Get started"}
                  </Link>
                </div>
              </Reveal>
            ))}
          </div>
          <ul className="mt-10 grid gap-4 text-ink-2 sm:grid-cols-3">
            {PRICING_FACTS.map((fact) => (
              <li key={fact} className="flex gap-3">
                <svg viewBox="0 0 24 24" className="mt-0.5 h-5 w-5 shrink-0 text-ok" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="m5 12.5 4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {fact}
              </li>
            ))}
          </ul>
        </section>

        {/* Close */}
        <section className="shell py-24 text-center sm:py-36">
          <Reveal>
            <h2 className="text-section mx-auto max-w-3xl">Who would you like to hear from tomorrow morning?</h2>
            <p className="text-lead mx-auto mt-5 max-w-xl text-ink-2">Set up the first check-in tonight.</p>
            <Link
              href="/signup"
              className="btn-primary mt-10 min-h-12 px-8 text-[1.0625rem]"
              data-umami-event="Try free clicked"
              data-umami-event-where="closing"
            >
              Try free
            </Link>
            <p className="mt-4 text-[0.9375rem] text-muted">No card needed. Missed calls are always free.</p>
          </Reveal>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
