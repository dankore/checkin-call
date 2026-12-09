import { ChimeSDKVoiceClient, CreateSipMediaApplicationCallCommand } from "@aws-sdk/client-chime-sdk-voice";
import { nextCallAt } from "../../src/lib/schedule.ts";
import type { Call, Person } from "../../src/lib/types.ts";
import { db, getPerson, moveCall } from "./db.ts";
import { env } from "./env.ts";
import { finish, startProcessing } from "./sma.ts";

const voice = new ChimeSDKVoiceClient({});

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

/** Runs every minute: plan scheduled calls, clean up stuck ones, dial what's due. */
export async function tick() {
  await planScheduled();
  await sweepStuck();
  await dialDue();
}

async function planScheduled() {
  const now = new Date();
  const { data, error } = await db()
    .from("people")
    .select("*")
    .eq("active", true)
    .neq("consent_status", "declined")
    .or(`next_call_at.is.null,next_call_at.lte.${now.toISOString()}`)
    .limit(200);
  if (error) throw new Error(`planScheduled: ${error.message}`);

  for (const person of data as Person[]) {
    const upcoming = nextCallAt(person.days, person.call_time.slice(0, 5), person.timezone, now);
    const due = person.next_call_at !== null;
    // Claim the slot: only one tick may move next_call_at forward and queue the call.
    let claim = db().from("people").update({ next_call_at: upcoming?.toISOString() ?? null }).eq("id", person.id);
    claim = due ? claim.eq("next_call_at", person.next_call_at!) : claim.is("next_call_at", null);
    const { data: claimed } = await claim.select("id");
    if (!due || !claimed?.length) continue;
    // A slot more than 30 minutes late (worker was down) is skipped, not called at a surprising time.
    const late = now.getTime() - new Date(person.next_call_at!).getTime() > 30 * 60_000;
    await db().from("calls").insert({
      owner_id: person.owner_id,
      person_id: person.id,
      reason: "scheduled",
      status: late ? "skipped" : "queued",
      scheduled_for: person.next_call_at,
      error: late ? "Missed the time slot while the service was unavailable." : null,
    });
  }
}

async function sweepStuck() {
  const { data } = await db()
    .from("calls")
    .select("*")
    .or(
      `and(status.eq.dialing,updated_at.lt.${minutesAgo(3)}),` +
        `and(status.eq.in_progress,updated_at.lt.${minutesAgo(8)}),` +
        `and(status.in.(recorded,processing),updated_at.lt.${minutesAgo(6)})`,
    )
    .limit(20);
  for (const call of (data ?? []) as Call[]) {
    if (call.status === "recorded" || call.status === "processing") {
      const moved = await moveCall(call.id, [call.status], { status: "recorded" });
      if (moved) await startProcessing(call.id);
      continue;
    }
    const person = await getPerson(call.person_id);
    if (person) await finish(call, person);
  }
}

async function dialDue() {
  const { data, error } = await db()
    .from("calls")
    .select("*")
    .eq("status", "queued")
    .lte("scheduled_for", new Date().toISOString())
    .order("scheduled_for")
    .limit(10);
  if (error) throw new Error(`dialDue: ${error.message}`);

  for (const call of data as Call[]) {
    const person = await getPerson(call.person_id);
    if (!person) continue;
    if (person.consent_status === "declined" || (!person.active && call.reason !== "manual")) {
      await moveCall(call.id, ["queued"], { status: "skipped", error: "Check-in is paused or was declined." });
      continue;
    }
    const { count } = await db()
      .from("calls")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", call.owner_id)
      .not("status", "in", "(queued,skipped)")
      .gt("created_at", minutesAgo(24 * 60));
    if ((count ?? 0) >= env.dailyCallCap) {
      await moveCall(call.id, ["queued"], { status: "skipped", error: "Daily call limit reached for this account." });
      continue;
    }
    const claimed = await moveCall(call.id, ["queued"], { status: "dialing", started_at: new Date().toISOString() });
    if (!claimed) continue;
    try {
      const out = await voice.send(
        new CreateSipMediaApplicationCallCommand({
          SipMediaApplicationId: env.smaId,
          FromPhoneNumber: env.fromNumber,
          ToPhoneNumber: person.phone,
          ArgumentsMap: { callId: call.id },
        }),
      );
      await moveCall(call.id, ["dialing", "in_progress"], {
        transaction_id: out.SipMediaApplicationCall?.TransactionId ?? null,
      });
    } catch (e) {
      console.error("dial failed", call.id, e);
      await moveCall(call.id, ["dialing"], { status: "failed", error: "We couldn't place this call. We'll try again at the next scheduled time." });
    }
  }
}
