import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, Section } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Terms · CheckIn Call" };

export default function Terms() {
  return (
    <LegalPage title="Terms" updated="December 9, 2026">
      <p>
        These terms cover your use of CheckIn Call, made by Dankore in Cedar Rapids, Iowa. By creating an account you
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

      <Section title="Preview">
        <p>
          CheckIn Call is free while in preview, with limits: 5 people per account, 5 questions per check-in, and a
          few test calls a day. Features and limits may change. If paid plans arrive, you will be asked before
          anything is charged.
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
          The service is provided as it is. To the extent the law allows, Dankore is not liable for missed calls, wrong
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
