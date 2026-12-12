import type { Call } from "./types";

export function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  const diff = date.getTime() - Date.now();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 60_000) return diff > 0 ? "in under a minute" : "just now";
  if (abs < 3_600_000) return rtf.format(Math.round(diff / 60_000), "minute");
  if (abs < 86_400_000) return rtf.format(Math.round(diff / 3_600_000), "hour");
  if (abs < 7 * 86_400_000) return rtf.format(Math.round(diff / 86_400_000), "day");
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function stamp(iso: string | null | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export const LIVE_STATUSES: Call["status"][] = ["queued", "dialing", "in_progress", "recorded", "processing"];

export const STATUS_TEXT: Record<Call["status"], string> = {
  queued: "Waiting to call",
  dialing: "Ringing",
  in_progress: "On the call",
  recorded: "Writing summary",
  processing: "Writing summary",
  completed: "Checked in",
  no_answer: "No answer",
  declined: "Declined calls",
  failed: "Call failed",
  skipped: "Skipped",
};

export const MOOD_TEXT = ["", "Low", "Down", "Okay", "Good", "Great"];

export function dollars(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}

/** Remaining answered calls in the current plan period. */
export function callsLeft(calls: number): number {
  return Math.max(0, Math.floor(calls));
}

export function creditsText(n: number): string {
  return `${n.toLocaleString("en-US")} ${Math.abs(n) === 1 ? "call" : "calls"}`;
}

export function planLabel(planId: string): string {
  if (planId === "trial") return "Free trial";
  if (planId === "none") return "No plan";
  return planId.charAt(0).toUpperCase() + planId.slice(1);
}
