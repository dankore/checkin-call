import Link from "next/link";
import { Logo } from "@/components/Logo";
import { TEMPLATES } from "@/lib/templates";

const STEPS = [
  {
    title: "Set it up once",
    body: "Add the person, their phone number, the days and time, and up to five questions. Pick a ready-made check-in or write your own.",
  },
  {
    title: "Their phone rings",
    body: "A friendly voice calls at the time you chose. They press 1 and just talk. No app, no smartphone needed. A flip phone works.",
  },
  {
    title: "You hear back in a minute",
    body: "You get a short summary by email: how they sound, what they said, and anything that needs you. Missed calls and worrying answers send an alert.",
  },
];

const TRUST = [
  ["Consent first", "The first call explains who set it up and asks them to agree. Pressing 2 stops every call."],
  ["Safety words", "Mentions of a fall, chest pain, trouble breathing, or self-harm are flagged urgent right away."],
  ["Learns their normal", "Each summary compares today with their last ten calls, so a quiet change doesn't slip by."],
  ["Missed means retry", "No answer? It tries again, then tells you. Voicemail never counts as a check-in."],
];

export default function Home() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-5 py-5">
        <Logo />
        <nav className="flex items-center gap-2">
          <Link href="/login" className="btn text-ink hover:text-brand">
            Sign in
          </Link>
          <Link href="/signup" className="btn-primary">
            Get started
          </Link>
        </nav>
      </header>

      <main className="flex-1">
        <section className="mx-auto grid w-full max-w-6xl items-center gap-12 px-5 pb-16 pt-8 md:grid-cols-[1.1fr_0.9fr] md:pt-16">
          <div>
            <p className="mb-4 inline-flex rounded-full bg-warm-soft px-3 py-1 text-sm font-semibold text-[#8a5a12]">
              Peace of mind, on a schedule
            </p>
            <h1 className="font-display text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
              A phone call that checks on the people you love.
            </h1>
            <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted">
              Choose who to call, when, and what to ask. They answer on any phone. A minute after they hang up, you
              know how they&apos;re doing, and you hear right away when something is off.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn-primary px-6 py-3 text-base">
                Set up a check-in
              </Link>
              <a href="#how" className="btn-ghost px-6 py-3 text-base">
                See how it works
              </a>
            </div>
            <p className="mt-4 text-sm text-muted">Free while in preview. US, Canada and UK numbers, Nigeria coming soon.</p>
          </div>

          <div className="card relative mx-auto w-full max-w-sm overflow-hidden p-0">
            <div className="bg-brand px-6 py-5 text-white">
              <p className="text-sm opacity-80">Monday, 7:00 PM</p>
              <p className="font-display text-2xl font-semibold">Calling Ahmed…</p>
            </div>
            <div className="space-y-3 p-6 text-[15px]">
              <p className="rounded-2xl rounded-tl-sm bg-paper px-4 py-3">
                Hi Ahmed, it&apos;s your check-in call from Mom. How are your classes going this week?
              </p>
              <p className="ml-8 rounded-2xl rounded-tr-sm bg-brand-soft px-4 py-3">
                Pretty good. Midterm Friday, so I&apos;m studying a lot.
              </p>
              <p className="rounded-2xl rounded-tl-sm bg-paper px-4 py-3">Are you eating and sleeping okay?</p>
              <p className="ml-8 rounded-2xl rounded-tr-sm bg-brand-soft px-4 py-3">
                Mostly. I&apos;m kind of out of grocery money though.
              </p>
            </div>
            <div className="border-t border-line bg-warm-soft/60 px-6 py-4 text-sm">
              <p className="font-semibold">Summary sent to Mom · 7:03 PM</p>
              <p className="mt-1 text-muted">Good mood, busy with a midterm Friday. Low on grocery money.</p>
            </div>
          </div>
        </section>

        <section id="how" className="border-y border-line bg-card">
          <div className="mx-auto w-full max-w-6xl px-5 py-16">
            <h2 className="font-display text-3xl font-semibold tracking-tight">How it works</h2>
            <ol className="mt-8 grid gap-6 md:grid-cols-3">
              {STEPS.map((step, i) => (
                <li key={step.title} className="rounded-2xl bg-paper p-6">
                  <span className="grid h-9 w-9 place-items-center rounded-full bg-brand font-semibold text-white">
                    {i + 1}
                  </span>
                  <h3 className="mt-4 text-lg font-semibold">{step.title}</h3>
                  <p className="mt-2 leading-relaxed text-muted">{step.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 py-16">
          <h2 className="font-display text-3xl font-semibold tracking-tight">Check in on anyone</h2>
          <p className="mt-3 max-w-2xl text-muted">
            Start from a ready-made check-in, then change anything: the days, the time, the questions, the voice.
          </p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {TEMPLATES.filter((t) => t.id !== "custom").map((t) => (
              <div key={t.id} className="card p-5">
                <h3 className="font-semibold">{t.label}</h3>
                <p className="mt-1 text-sm text-muted">{t.blurb}</p>
                <ul className="mt-4 space-y-2 text-sm">
                  {t.questions.slice(0, 3).map((q) => (
                    <li key={q} className="rounded-lg bg-paper px-3 py-2">
                      “{q}”
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="bg-ink text-white">
          <div className="mx-auto w-full max-w-6xl px-5 py-16">
            <h2 className="font-display text-3xl font-semibold tracking-tight">Built to be trusted</h2>
            <div className="mt-8 grid gap-6 sm:grid-cols-2">
              {TRUST.map(([title, body]) => (
                <div key={title} className="rounded-2xl border border-white/10 p-6">
                  <h3 className="text-lg font-semibold text-warm">{title}</h3>
                  <p className="mt-2 leading-relaxed text-white/75">{body}</p>
                </div>
              ))}
            </div>
            <p className="mt-8 text-sm text-white/60">
              CheckIn Call is not an emergency service. Every call ends with the local emergency number, like 911 and
              988 in the US, 999 in the UK, or 112 in Nigeria.
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-6xl px-5 py-16 text-center">
          <h2 className="font-display text-3xl font-semibold tracking-tight">Who would you like to hear from?</h2>
          <p className="mx-auto mt-3 max-w-xl text-muted">It takes two minutes to set up the first check-in.</p>
          <Link href="/signup" className="btn-primary mt-8 px-6 py-3 text-base">
            Get started free
          </Link>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-6 text-sm text-muted">
          <span>© {new Date().getFullYear()} Dankore Software</span>
          <span>Built on AWS Amplify, Amazon Connect, Lex and Bedrock</span>
        </div>
      </footer>
    </div>
  );
}
