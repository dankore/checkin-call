"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { NameForm } from "@/components/NameForm";
import { track } from "@/lib/analytics";

const NEXT = [
  ["Add someone", "Their name, number, and the days and time to call."],
  ["We ask them first", "The first call says who set it up and asks if they agree."],
  ["You get the notes", "After each call, a short summary lands in your email."],
  ["Your first 3 calls are free", "You start with 10 free credits. A credit is one answered minute, and missed calls are free."],
];

export default function WelcomePage() {
  const router = useRouter();

  return (
    <div className="grid items-start gap-6 pt-4 md:pt-10 lg:grid-cols-2 lg:gap-10">
      <section className="card space-y-5 p-8">
        <div>
          <p className="text-sm font-semibold text-gold-text">You’re in</p>
          <h1 className="mt-1 font-display text-3xl font-medium">What should we call you?</h1>
          <p className="mt-2 text-sm text-muted">
            We use it in your emails and to fill in who the calls are from. You can change it any time.
          </p>
        </div>
        <NameForm submitLabel="Continue" onSaved={() => {
            track("Welcome finished", { name: true });
            router.replace("/app");
          }}
        >
          <p className="text-center text-sm">
            <Link href="/app" className="btn-quiet" data-umami-event="Welcome finished" data-umami-event-name="false">
              Skip for now
            </Link>
          </p>
        </NameForm>
      </section>

      <section className="space-y-4 p-2 lg:pt-8">
        <h2 className="font-display text-2xl font-medium">What happens next</h2>
        <ol className="space-y-4">
          {NEXT.map(([title, body], i) => (
            <li key={title} className="flex gap-4">
              <span className="seg-on grid h-9 w-9 shrink-0 place-items-center rounded-full font-display text-lg">{i + 1}</span>
              <div>
                <p className="font-semibold">{title}</p>
                <p className="text-ink-2">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
