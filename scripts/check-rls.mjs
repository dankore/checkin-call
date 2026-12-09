// Checks the row level security rules against the LOCAL stack or a preview deployment (never production).
// AMPLIFY_BACKEND_URL=... AMPLIFY_BACKEND_PUBLISHABLE_KEY=... CHECK_PASSWORD=... node scripts/check-rls.mjs
import { createClientFromEnv } from "@aws-amplifygen3/backend-client-js";

const password = process.env.CHECK_PASSWORD;
const results = [];
const check = (name, ok, detail = "") => results.push({ name, ok, detail });

async function user(tag) {
  const backend = createClientFromEnv();
  const email = `ck-rls-${tag}-${Date.now()}@dankore.com`;
  console.log("test user:", email);
  const up = await backend.auth.signUp.email({ email, password, name: tag });
  if (up.error) throw new Error(up.error.message);
  const inn = await backend.auth.signIn.email({ email, password });
  if (inn.error) throw new Error(inn.error.message);
  return backend;
}

const person = (n) => ({
  name: `Test ${n}`,
  phone: "+13195550100",
  from_name: "Tester",
  questions: ["How are you?"],
  alert_emails: ["ck-rls@dankore.com"],
});

const a = await user("a");
const b = await user("b");

const ins = await a.from("people").insert(person(1)).select().single();
check("owner can add a person", !ins.error, ins.error?.message);
const id = ins.data?.id;

check("other user sees none", ((await b.from("people").select("id")).data ?? []).length === 0);
check("anonymous sees none", ((await createClientFromEnv().from("people").select("id")).data ?? []).length === 0);

const consent = await a.from("people").update({ consent_status: "granted" }).eq("id", id);
check("owner cannot fake consent", Boolean(consent.error), consent.error?.code);

const bad = await a.from("people").insert({ ...person(2), phone: "+445555555555" });
check("non US/Canada number refused", Boolean(bad.error), bad.error?.code);

const callNow = await a.from("calls").insert({ person_id: id, status: "queued", reason: "manual" });
check("owner can queue a Call now", !callNow.error, callNow.error?.message);

const fake = await a.from("calls").insert({ person_id: id, status: "completed", reason: "manual" });
check("owner cannot insert a completed call", Boolean(fake.error), fake.error?.code);

const steal = await b.from("calls").insert({ person_id: id, status: "queued", reason: "manual" });
check("other user cannot call someone else's person", Boolean(steal.error), steal.error?.code);

for (let i = 2; i <= 5; i++) await a.from("people").insert(person(i));
const sixth = await a.from("people").insert(person(6));
check("sixth person refused (cap of 5)", Boolean(sixth.error), sixth.error?.code);

const del = await b.from("people").delete().eq("id", id).select();
check("other user cannot delete", (del.data ?? []).length === 0);

await a.from("people").delete().neq("id", "00000000-0000-0000-0000-000000000000");

for (const r of results) console.log(r.ok ? "PASS" : "FAIL", r.name, r.detail ? `(${r.detail})` : "");
process.exitCode = results.every((r) => r.ok) ? 0 : 1;
