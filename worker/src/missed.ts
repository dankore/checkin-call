import type { Call, Person } from "../../src/lib/types.ts";
import { db } from "./db.ts";
import { trackServer } from "./analytics.ts";
import { raiseAlert } from "./notify.ts";

/** After a call ends as no_answer: queue a retry, or tell the owner when retries are used up. */
export async function handleMissed(call: Call, person: Person) {
  await trackServer("Call not answered", { reason: call.reason, attempt: call.attempt });
  if (call.reason === "manual") return;
  if (call.attempt <= person.max_retries) {
    const at = new Date(Date.now() + person.retry_minutes * 60_000).toISOString();
    const { error } = await db().from("calls").insert({
      owner_id: person.owner_id,
      person_id: person.id,
      status: "queued",
      reason: "retry",
      attempt: call.attempt + 1,
      scheduled_for: at,
    });
    if (error) throw new Error(`queue retry: ${error.message}`);
    return;
  }
  const tries = call.attempt === 1 ? "once" : `${call.attempt} times`;
  await raiseAlert(
    person,
    call,
    "watch",
    `${person.name} missed their check-in`,
    `We called ${person.name} ${tries} and didn't reach them. You may want to call them yourself.`,
  );
}
