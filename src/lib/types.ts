import type { TemplateId } from "./templates";

export type Person = {
  id: string;
  owner_id: string;
  name: string;
  phone: string;
  from_name: string;
  template: TemplateId;
  questions: string[];
  notes: string;
  days: number[];
  call_time: string;
  timezone: string;
  voice: string;
  alert_emails: string[];
  max_retries: number;
  retry_minutes: number;
  active: boolean;
  consent_status: "pending" | "granted" | "declined";
  consent_at: string | null;
  next_call_at: string | null;
  created_at: string;
};

/** `transcript` is the words heard for this question; `meaning` is what they meant, after any correction. */
export type Answer = { question: string; transcript?: string; meaning?: string };

/** One line of the spoken conversation: "caller" is CheckIn Call, "person" is who we phoned. */
export type Turn = { who: "caller" | "person"; text: string; at: string };

export type CallStatus =
  | "queued"
  | "dialing"
  | "in_progress"
  | "recorded"
  | "processing"
  | "completed"
  | "no_answer"
  | "declined"
  | "failed"
  | "skipped";

export type Call = {
  id: string;
  owner_id: string;
  person_id: string;
  status: CallStatus;
  reason: "scheduled" | "manual" | "retry";
  attempt: number;
  scheduled_for: string;
  transaction_id: string | null;
  started_at: string | null;
  answered_at: string | null;
  ended_at: string | null;
  answers: Answer[];
  turns: Turn[];
  summary: string | null;
  mood: number | null;
  energy: number | null;
  concern: "none" | "watch" | "urgent" | null;
  flags: string[];
  change_note: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
};

export type Alert = {
  id: string;
  owner_id: string;
  person_id: string;
  call_id: string | null;
  level: "info" | "watch" | "urgent";
  title: string;
  body: string;
  emailed_at: string | null;
  read_at: string | null;
  created_at: string;
};

export type CreditKind =
  | "trial"
  | "admin"
  | "call"
  | "text"
  | "purchase"
  | "period"
  | "cancel"
  | "refund"
  | "dispute";

export type TextMode = "off" | "alerts" | "all";

export type TextSettings = { phone: string; verified_at: string | null; mode: TextMode; opted_out_at: string | null };

export type TextPlace = { id: string; texting: boolean; credits_per_text: number; text_channel: "sms" | "whatsapp" };

export type CreditEntry = {
  id: string;
  delta: number;
  kind: CreditKind;
  note: string | null;
  amount_cents: number | null;
  created_at: string;
};

export type PlanOffer = {
  id: string;
  name: string;
  calls: number;
  price_cents: number;
  price_id?: string | null;
  url: string | null;
  link_id?: string | null;
};

export type AccountPlan = {
  id: string;
  status: "none" | "trialing" | "active" | "canceled" | "expired" | "past_due";
  calls_included: number;
  period_start: string | null;
  period_end: string | null;
};

export type Credits = {
  /** Answered calls left in the current period. */
  balance: number;
  /** Balance less holds for calls ringing right now. */
  available: number;
  trial_claimed: boolean;
  can_call: boolean;
  plan: AccountPlan;
  settings: {
    trial_credits: number;
    trial_days: number;
    max_call_minutes: number;
    cost_cents_per_minute?: number;
    plans: PlanOffer[];
  };
  history: CreditEntry[];
};
