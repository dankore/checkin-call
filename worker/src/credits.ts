import { countryForPhone } from "../../src/lib/countries.ts";
import type { Call, Person } from "../../src/lib/types.ts";
import { db } from "./db.ts";
import { env } from "./env.ts";
import { raiseAlert } from "./notify.ts";

export const OUT_OF_CREDITS_TITLE = "Calls are paused: out of credits";

/** Whether the owner has at least one minute of calling left after calls already ringing. */
export async function canAfford(person: Person): Promise<boolean> {
  const [available, rate] = await Promise.all([
    db().rpc("available_credits", { owner: person.owner_id }),
    db().from("countries").select("credits_per_minute").eq("id", countryForPhone(person.phone).id).maybeSingle(),
  ]);
  if (available.error) throw new Error(`available_credits: ${available.error.message}`);
  const perMinute = (rate.data as { credits_per_minute?: number } | null)?.credits_per_minute ?? 1;
  return (available.data as number) >= perMinute;
}

/** Charges an answered call; safe to call more than once. */
export async function chargeCall(callId: string) {
  const { error } = await db().rpc("charge_call", { target: callId });
  if (error) console.error("charge_call failed", callId, error.message);
}

/** Catches answered calls whose charge was missed (a crash between the call ending and the charge). */
export async function chargeUncharged() {
  const { error } = await db().rpc("charge_uncharged");
  if (error) console.error("charge_uncharged failed", error.message);
}

export async function grantMissingTrials() {
  const { error } = await db().rpc("grant_missing_trials");
  if (error) console.error("grant_missing_trials failed", error.message);
}

/** Tells the owner their calls are paused, at most once a day. */
export async function notifyOutOfCredits(person: Person, call: Call) {
  const since = new Date(Date.now() - 24 * 60 * 60_000).toISOString();
  const { count } = await db()
    .from("alerts")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", person.owner_id)
    .eq("title", OUT_OF_CREDITS_TITLE)
    .gt("created_at", since);
  if ((count ?? 0) > 0) return;
  // Only the account holder hears about billing, and only at an address they proved they own.
  const { data: account } = await db()
    .from("accounts")
    .select("email")
    .eq("user_id", person.owner_id)
    .eq("email_verified", true)
    .maybeSingle();
  const to = (account as { email?: string } | null)?.email ? [(account as { email: string }).email] : [];
  const link = env.appUrl ? `${env.appUrl}/app/settings/credits` : "the Credits page in Settings";
  await raiseAlert(
    person,
    call,
    "info",
    OUT_OF_CREDITS_TITLE,
    `We didn't place today's check-in call to ${person.name} because your account is out of credits. ` +
      `Schedules are kept. Add credits and calls start again at the next time slot: ${link}`,
    to,
  );
}
