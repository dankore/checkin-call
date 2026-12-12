import type { Metadata } from "next";
import { LegalPage, Section } from "@/components/LegalPage";

export const metadata: Metadata = { title: "Privacy · CheckIn Call" };

export default function Privacy() {
  return (
    <LegalPage title="Privacy" updated="December 10, 2026">
      <p>
        CheckIn Call is made by Dankore Software in Cedar Rapids, Iowa. This page says what we keep, why, and how to have it
        removed. The short version: we keep only what the check-ins need, we never sell it, and no call audio is
        stored.
      </p>

      <Section title="What we keep about you">
        <p>
          Your email address and, if you give it, your name. If you sign in with Google, we receive your name, email
          address and profile picture from Google, and nothing else from your Google account. We also keep your
          plan and call allowance, and their history: free trial, answered calls, text alerts, and subscription payments.
        </p>
        <p>
          If you turn on text alerts, we keep your mobile number, when you confirmed it, and which alerts you want.
          We use it only to send the CheckIn Call alerts you asked for. We never sell or share your mobile number or
          your consent to get texts with anyone for marketing.
        </p>
      </Section>

      <Section title="What we keep about the people you add">
        <p>
          Their name, phone number, the questions you chose, the days and time of their calls, and their time zone.
          For each call we keep whether it was answered, the text of the conversation and their answers, a short
          summary, a mood score and a concern level.
        </p>
        <p>
          Before the first check-in, the call says who set it up and asks them to agree. Pressing 2 declines, which
          stops every call and tells you.
        </p>
      </Section>

      <Section title="Call audio">
        <p>
          Calls are placed with Amazon Connect. Answers are turned into text by Amazon Lex during the call, and only
          the words are kept. No recording of anyone’s voice is stored.
        </p>
      </Section>

      <Section title="Who handles the data">
        <p>
          Everything runs on Amazon Web Services in the United States: AWS Amplify for the app and database, Amazon
          Connect and Lex for calls, Amazon Bedrock to write the summary, Amazon SES for email, and AWS End User Messaging for text alerts (and Meta, for WhatsApp alerts in Nigeria). Summaries are made
          by a model on Bedrock, and AWS does not use them to train models. Google handles sign-in only if you choose
          it. When you subscribe, Stripe takes the payment: your card details go to Stripe and never reach us. We
          receive only the amount, your email, and a payment reference.
        </p>
        <p>
          To learn which pages and features help people, we count visits and actions (like “check-in created” or
          “call completed”) with Umami, an analytics tool we run ourselves at analytics.dankore.com. It sets no
          cookies, and it never receives names, emails, phone numbers, or what anyone said on a call.
        </p>
      </Section>

      <Section title="Who can see it">
        <p>
          Only you. Each person and their calls belong to the account that added them, and the database enforces that
          on every request. We look at data only to fix a problem you report or when the law requires it, and every
          time our staff open an account, it is logged.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p>
          Answers and summaries stay until you delete the person or your account. Deleting a person removes their
          calls with them. To delete your account and everything in it, open Settings, then Delete account. Your
          people, calls and notes are deleted at once, and your sign-in within a minute. You can download a copy of
          your data from Settings first.
        </p>
      </Section>

      <Section title="Questions">
        <p>
          Write to{" "}
          <a href="mailto:checkin@dankore.com" className="font-semibold text-ink underline">
            checkin@dankore.com
          </a>
          . A person reads every email.
        </p>
      </Section>
    </LegalPage>
  );
}
