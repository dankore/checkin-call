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

export type Answer = { question: string; transcript?: string };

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
