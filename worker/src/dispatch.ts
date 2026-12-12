import { ConnectClient, DescribeContactCommand, StartOutboundVoiceContactCommand } from "@aws-sdk/client-connect";
import { countryForPhone } from "../../src/lib/countries.ts";
import { nextCallAt } from "../../src/lib/schedule.ts";
import type { Call, Person } from "../../src/lib/types.ts";
import { removeDeletedAccounts, syncAccounts } from "./accounts.ts";
import { canAfford, chargeUncharged, expireStaleTrials, grantMissingTrials, notifyOutOfCredits } from "./credits.ts";
import { db, getPerson, moveCall } from "./db.ts";
import { env } from "./env.ts";
import { sendPendingCodes } from "./texts.ts";
import { finish, startProcessing } from "./voice.ts";

const connect = new ConnectClient({});

const minutesAgo = (n: number) => new Date(Date.now() - n * 60_000).toISOString();

/** Runs every minute: plan scheduled calls, clean up stuck ones, dial what's due, then account housekeeping. */
export async function tick() {
  const steps = [
    sendPendingCodes,
    planScheduled,
    sweepStuck,
    dialDue,
    chargeUncharged,
    removeDeletedAccounts,
    syncAccounts,
    grantMissingTrials,
    expireStaleTrials,
  ];
  const failed: unknown[] = [];
  for (const step of steps) {
    try {
      await step();
    } catch (e) {
      console.error(`${step.name} failed`, e);
      failed.push(e);
    }
  }
  if (failed.length) throw failed[0];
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
    let upcoming: Date | null;
    try {
      upcoming = nextCallAt(person.days, person.call_time.slice(0, 5), person.timezone, now);
    } catch (e) {
      console.error(`planScheduled: person ${person.id}`, e);
      continue;
    }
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
      `status.in.(dialing,in_progress),` +
        `and(status.in.(recorded,processing),updated_at.lt.${minutesAgo(6)})`,
    )
    .limit(20);
  for (const call of (data ?? []) as Call[]) {
    if (call.status === "recorded" || call.status === "processing") {
      const moved = await moveCall(call.id, [call.status], { status: "recorded" });
      if (moved) await startProcessing(call.id);
      continue;
    }
    if (!(await hasEnded(call))) continue;
    const person = await getPerson(call.person_id);
    if (person) await finish(call.id, person, "ended");
  }
}

/** Asks Connect whether the call is over; falls back to age when the contact can't be read. */
async function hasEnded(call: Call) {
  const age = Date.now() - new Date(call.updated_at).getTime();
  if (!call.transaction_id) return age > 3 * 60_000;
  try {
    const { Contact } = await connect.send(
      new DescribeContactCommand({ InstanceId: env.connectInstanceId, ContactId: call.transaction_id }),
    );
    return Boolean(Contact?.DisconnectTimestamp) || age > 15 * 60_000;
  } catch (e) {
    console.warn("describe contact failed", call.id, e);
    return age > 10 * 60_000;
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
    const place = countryForPhone(person.phone);
    const { data: switched } = await db().from("countries").select("callable").eq("id", place.id).maybeSingle();
    if (!(switched as { callable?: boolean } | null)?.callable) {
      await moveCall(call.id, ["queued"], { status: "skipped", error: `Calls to ${place.name} aren't switched on yet.` });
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
    if (!(await canAfford(person))) {
      const skipped = await moveCall(call.id, ["queued"], {
        status: "skipped",
        error: "Plan limit reached. Pick a plan and calls start again at the next time slot.",
      });
      if (skipped) await notifyOutOfCredits(person, call);
      continue;
    }
    const claimed = await moveCall(call.id, ["queued"], { status: "dialing", started_at: new Date().toISOString() });
    if (!claimed) continue;
    try {
      const out = await connect.send(
        new StartOutboundVoiceContactCommand({
          InstanceId: env.connectInstanceId,
          ContactFlowId: env.contactFlowId,
          SourcePhoneNumber: env.fromNumber,
          DestinationPhoneNumber: person.phone,
          ClientToken: call.id,
          Attributes: { callId: call.id, personId: person.id, voice: person.voice, stage: "start", tries: "0", input: "-", ack: "-" },
        }),
      );
      await moveCall(call.id, ["dialing", "in_progress"], { transaction_id: out.ContactId ?? null });
    } catch (e) {
      console.error("dial failed", call.id, e);
      await moveCall(call.id, ["dialing"], { status: "failed", error: "We couldn't place this call. We'll try again at the next scheduled time." });
    }
  }
}
