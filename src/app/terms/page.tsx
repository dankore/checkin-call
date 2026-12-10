import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms · CheckIn Call" };

export default function Terms() {
  return (
    <LegalPage title="Terms" updated="December 10, 2026">
      <p>
        These terms cover your use of CheckIn Call, made by Dankore Software in Cedar Rapids, Iowa. By creating an account you
        agree to them.
      </p>

      <Section title="Not an emergency service">
        <p>
          CheckIn Call is a way to hear how someone is doing. It is not a medical, safety or emergency service, and a
          call can be missed, late or misunderstood. If someone may be in danger, call 911 (or 988 for a mental health
          crisis) in the US and Canada, or 999 in the UK.
        </p>
      </Section>

      <Section title="Only call people who agree">
        <p>
          Add only people you know and who would welcome the calls. Every first call asks them to agree, and you must
          not try to get around that or use the service to harass, mislead or sell to anyone.
        </p>
      </Section>

      <Section title="Credits and payment">
        <p>
          Calls are paid for with credits. One credit covers one answered minute to a US, Canada or UK number; other
          countries use more credits a minute, as shown in the app. Minutes are rounded up, and a call stops at 5
          minutes. Calls nobody answers, calls that are declined, and calls that fail on our side use no credits.
        </p>
        <p>
          New accounts get free credits once, enough for about 3 calls. One free trial per person: a second account
          with the same email address gets none. Bought credits never expire. You can schedule as many calls as you
          like, but a call only goes out while you have credits; when they run out, calls pause and we email you.
        </p>
        <p>
          Payments are one-time, in US dollars, handled by Stripe. We never charge you automatically. Unused credits
          bought in the last 30 days can be refunded: email us. A refund or card dispute removes the credits it paid
          for. Free credits have no cash value. Prices may change, but never for credits you already hold.
        </p>
        <p>
          An account can have up to 100 people and up to 20 Call now calls a day, to keep the service safe for
          everyone.
        </p>
      </Section>

      <Section title="Text alerts">
        <p>
          You can choose to get your alerts by text as well as email, at your own mobile number only. In Nigeria they
          come by WhatsApp. You confirm the number with a code first. How many texts you get depends on your
          check-ins and the option you pick: urgent and missed calls only, or a note after every check-in. Each text
          uses credits, shown in the app before you turn texts on; a long one can count as two. If you run out of
          credits, texts stop and emails still arrive.
        </p>
        <p>
          Message and data rates may apply. Reply STOP to any text to stop them, and HELP for help, or turn them off
          in Settings. Carriers are not liable for delayed or undelivered messages. Texts are a convenience, never a
          way to reach emergency help.
        </p>
      </Section>

      <Section title="Your account">
        <p>
          Keep access to your email or Google account safe, since that is how you sign in. We may suspend an account
          that breaks these terms. You can stop at any time and ask us to delete your data, as described in the{" "}
          <Link href="/privacy" className="font-semibold text-ink underline">
            privacy page
          </Link>
          .
        </p>
      </Section>

      <Section title="No warranty">
        <p>
          The service is provided as it is. To the extent the law allows, Dankore Software is not liable for missed calls, wrong
          summaries, or decisions made from them.
        </p>
      </Section>

      <Section title="Contact">
        <p>
          Questions about these terms go to{" "}
          <a href="mailto:checkin@dankore.com" className="font-semibold text-ink underline">
            checkin@dankore.com
          </a>
          .
        </p>
      </Section>
    </LegalPage>
  );
}
