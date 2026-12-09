// Places a real test check-in call on a preview deployment: signs in (or signs up) a test account,
// makes sure one person with TEST_PHONE exists, and queues a "Call now".
// AMPLIFY_BACKEND_URL=... AMPLIFY_BACKEND_PUBLISHABLE_KEY=... TEST_EMAIL=... TEST_PASSWORD=... \
//   TEST_PHONE=+13195550100 ALERT_EMAIL=... node scripts/call-me.mjs
import { createClientFromEnv } from "@aws-amplifygen3/backend-client-js";

const { TEST_EMAIL: email, TEST_PASSWORD: password, TEST_PHONE: phone, ALERT_EMAIL: alertEmail } = process.env;
if (!email || !password || !phone || !alertEmail) throw new Error("set TEST_EMAIL, TEST_PASSWORD, TEST_PHONE, ALERT_EMAIL");

const backend = createClientFromEnv();
let auth = await backend.auth.signIn.email({ email, password });
if (auth.error) {
  const up = await backend.auth.signUp.email({ email, password, name: "CheckIn test" });
  if (up.error) throw new Error(up.error.message);
  auth = await backend.auth.signIn.email({ email, password });
  if (auth.error) throw new Error(auth.error.message);
}

let { data: person } = await backend.from("people").select("*").eq("phone", phone).maybeSingle();
if (!person) {
  const added = await backend
    .from("people")
    .insert({
      name: "Adamu",
      phone,
      from_name: "Fatima",
      template: "elder",
      questions: ["How are you feeling today?", "Did you sleep well last night?", "Is there anything you need this week?"],
      alert_emails: [alertEmail],
      days: [1, 3, 5],
      call_time: "10:00",
      timezone: "America/Chicago",
      active: false,
    })
    .select()
    .single();
  if (added.error) throw new Error(added.error.message);
  person = added.data;
}

const call = await backend.from("calls").insert({ person_id: person.id, status: "queued", reason: "manual" }).select().single();
if (call.error) throw new Error(call.error.message);
console.log("queued call", call.data.id, "for person", person.id, "consent:", person.consent_status);
