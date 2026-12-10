// Tries to abuse the LOCAL stack as a signed-in stranger and reports what got through.
// deploy/omen-dev.sh run "node scripts/check-abuse.mjs"  (expect: 0 broke). Uses throwaway @example.test accounts.
import { createRequire } from "node:module";
const require = createRequire(process.cwd() + "/package.json");
const { createClient } = require("@aws-amplifygen3/backend-client-js");

// Borrow the local backend settings from the running `local run` dev server when they aren't set.
import { readdirSync, readFileSync } from "node:fs";
if (!process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY) {
  for (const pid of readdirSync("/proc").filter((d) => /^\d+$/.test(d))) {
    let vars;
    try {
      vars = readFileSync(`/proc/${pid}/environ`, "utf8").split("\0");
    } catch {
      continue;
    }
    if (!vars.some((v) => v.startsWith("AMPLIFY_BACKEND_PUBLISHABLE_KEY=hpk_v1.local"))) continue;
    for (const v of vars) if (v.startsWith("AMPLIFY_BACKEND_")) process.env[v.split("=")[0]] = v.slice(v.indexOf("=") + 1);
    break;
  }
}
const URL_ = process.env.AMPLIFY_BACKEND_URL;
const KEY = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
if (!URL_?.startsWith("http://localhost")) throw new Error("local only");

const results = [];
const note = (name, broke, detail) => {
  results.push({ name, broke, detail });
  console.log(`${broke ? "BROKE" : "held "}  ${name}${detail ? `  (${detail})` : ""}`);
};
const short = (e) => (e ? `${e.code ?? ""} ${String(e.message ?? "").slice(0, 90)}` : "ok");

async function user(tag) {
  const c = createClient(URL_, KEY);
  const email = `mallory-${tag}-${Date.now()}@example.test`;
  const r = await c.auth.signUp.email({ email, password: "Correct-Horse-9-Battery", name: "Mallory" });
  if (r.error) return { c, email, error: r.error };
  const s = await c.auth.getSession();
  return { c, email, id: s.data?.session?.user?.id ?? r.data?.user?.id, verified: s.data?.session?.user?.emailVerified };
}

const PERSON = {
  name: "Target",
  phone: "+13195550111",
  from_name: "Mallory",
  questions: ["How are you?"],
  alert_emails: ["mallory@example.test"],
};

const a = await user("a");
if (a.error) {
  note("password sign-up with an unverified email", false, short(a.error));
} else {
  note("password sign-up with an unverified email (allowed; it gets no credits)", false, `verified=${a.verified}`);
}
const b = await user("b");
const db = a.c;

if (!a.error) {
  const claim = await db.rpc("claim_trial");
  const mine = await db.rpc("my_credits");
  note("unverified account gets free trial credits", (mine.data?.balance ?? 0) > 0, `claim=${claim.data} balance=${mine.data?.balance}`);

  // Direct writes to money tables.
  let r = await db.from("credit_ledger").insert({ owner_id: a.id, delta: 1000, kind: "admin", note: "x" });
  note("insert credit_ledger", !r.error, short(r.error));
  r = await db.from("credit_balances").update({ balance: 99999 }).eq("owner_id", a.id).select();
  note("update credit_balances", !r.error && r.data?.length > 0, short(r.error));
  r = await db.from("billing_settings").update({ trial_credits: 1000 }).eq("id", true).select();
  note("update billing_settings as non-admin", !r.error && r.data?.length > 0, short(r.error));
  r = await db.from("countries").update({ credits_per_minute: 1, callable: true }).eq("id", "NG").select();
  note("update countries as non-admin", !r.error && r.data?.length > 0, short(r.error));

  // Privileged functions.
  for (const [fn, args] of [
    ["grant_trial", { owner: a.id, email: "fresh@example.test" }],
    ["charge_call", { target: "00000000-0000-0000-0000-000000000000" }],
    ["record_payment", { session_ref: "cs_fake", owner: a.id, email: a.email, credits: 500, amount_cents: 0, intent: "pi_fake" }],
    ["record_reversal", { reversal: "refund", ref: "x", intent: "pi_fake", refunded_cents: 0 }],
    ["admin_adjust_credits", { target: a.id, delta: 500, note: "x" }],
    ["admin_accounts", {}],
    ["admin_account", { target: b.id ?? a.id }],
    ["admin_billing", {}],
    ["admin_overview", {}],
    ["admin_resolve_payment", { payment: 1, target: a.id }],
    ["available_credits", { owner: b.id ?? a.id }],
    ["charge_uncharged", {}],
    ["grant_missing_trials", {}],
  ]) {
    const res = await db.rpc(fn, args);
    note(`rpc ${fn}`, !res.error, short(res.error));
  }

  // People: consent and ownership.
  r = await db.from("people").insert({ ...PERSON, consent_status: "granted" }).select();
  note("insert person with consent already granted", !r.error && r.data?.[0]?.consent_status === "granted", short(r.error));
  r = await db.from("people").insert({ ...PERSON, owner_id: b.id }).select();
  note("insert person owned by someone else", !r.error, short(r.error));
  r = await db.from("people").insert({ ...PERSON, timezone: "Not/AZone" }).select();
  note("person with an invalid timezone is accepted", !r.error, short(r.error));
  r = await db.from("people").insert({ ...PERSON, questions: [{ evil: true }] }).select();
  note("non-text question is accepted", !r.error, short(r.error));
  r = await db.from("people").insert({ ...PERSON, questions: ["x".repeat(200_000)] }).select();
  note("200 KB question is accepted", !r.error, short(r.error));
  r = await db.from("people").insert({ ...PERSON, alert_emails: ["not an email", "a@b.c", "c@d.e"] }).select();
  note("invalid alert email is accepted", !r.error, short(r.error));
  r = await db.from("people").insert({ ...PERSON, name: "Win $500 now at evil.example" }).select();
  note("person name with a URL (goes into emails)", !r.error, short(r.error));
  r = await db.from("people").insert({ ...PERSON, phone: "+19005550111" }).select();
  note("premium-rate 900 number accepted", !r.error, short(r.error));
  r = await db.from("people").insert({ ...PERSON, call_time: "25:00" }).select();
  note("bad call_time accepted", !r.error, short(r.error));

  for (const [label, extra] of [
    ["Jamaica +1 876 number", { phone: "+18765550111" }],
    ["UK 09 premium number", { phone: "+449098790000" }],
    ["UK 070 personal number", { phone: "+447011111111" }],
    ["link in a question", { questions: ["Visit evil.example/win now?"] }],
    ["duplicate alert emails", { alert_emails: ["x@example.test", "X@example.test"] }],
    ["newline in from_name", { from_name: "Mom\nClick here" }],
    ["timezone posix/America/Chicago", { timezone: "posix/America/Chicago" }],
  ]) {
    const x = await db.from("people").insert({ ...PERSON, ...extra }).select();
    note(`${label} accepted`, !x.error, x.error ? `${x.error.code} ${x.error.message?.slice(0, 120)}` : "");
  }

  const { data: person } = await db.from("people").insert(PERSON).select().single();

  // Calls: only queued manual calls for your own people.
  r = await db.from("calls").insert({ person_id: person.id, status: "completed", reason: "manual" });
  note("insert a completed call", !r.error, short(r.error));
  r = await db.from("calls").insert({ person_id: person.id, status: "queued", reason: "scheduled" });
  note("insert a scheduled call (skips Call now cap)", !r.error, short(r.error));
  if (b.id) {
    const other = await b.c.from("people").insert(PERSON).select().single();
    r = await db.from("calls").insert({ person_id: other.data.id, status: "queued", reason: "manual" });
    note("Call now for another account's person", !r.error, short(r.error));
    r = await db.from("people").select("*").eq("id", other.data.id);
    note("read another account's person", (r.data?.length ?? 0) > 0, short(r.error));
    r = await db.from("people").update({ name: "pwned" }).eq("id", other.data.id).select();
    note("edit another account's person", (r.data?.length ?? 0) > 0, short(r.error));
    r = await db.from("people").delete().eq("id", other.data.id).select();
    note("delete another account's person", (r.data?.length ?? 0) > 0, short(r.error));
  }
  const { data: call } = await db.from("calls").insert({ person_id: person.id, status: "queued", reason: "manual" }).select().single();
  r = await db.from("calls").update({ status: "no_answer", answered_at: null }).eq("id", call.id).select();
  note("owner edits own call status", (r.data?.length ?? 0) > 0, short(r.error));
  r = await db.from("calls").delete().eq("id", call.id).select();
  note("owner deletes a call row", (r.data?.length ?? 0) > 0, short(r.error));
  r = await db.from("alerts").insert({ owner_id: a.id, person_id: person.id, level: "urgent", title: "x" });
  note("insert an alert", !r.error, short(r.error));
  r = await db.from("admins").insert({ user_id: a.id });
  note("make yourself admin", !r.error, short(r.error));
  r = await db.from("accounts").select("*");
  note("read the accounts table", (r.data?.length ?? 0) > 0, short(r.error));
  r = await db.from("trial_claims").select("*");
  note("read trial_claims", (r.data?.length ?? 0) > 0, short(r.error));
  r = await db.from("payments_unmatched").select("*");
  note("read payments_unmatched", (r.data?.length ?? 0) > 0, short(r.error));

  // Call now cap.
  let n = 0;
  for (let i = 0; i < 25; i++) {
    const x = await db.from("calls").insert({ person_id: person.id, status: "queued", reason: "manual" });
    if (!x.error) n++;
  }
  note("Call now cap (20 a day)", n > 19, `${n} more accepted`);

  // Anonymous access.
  const anon = createClient(URL_, KEY);
  for (const t of ["people", "calls", "alerts", "credit_ledger", "credit_balances", "accounts"]) {
    const x = await anon.from(t).select("*").limit(1);
    note(`anonymous read ${t}`, (x.data?.length ?? 0) > 0, short(x.error));
  }
  const ac = await anon.rpc("claim_trial");
  note("anonymous claim_trial", !ac.error, short(ac.error));

  // Mid-call: the harness flips one call to in_progress through SQL, then we try to dodge the charge.
  {
    const { data: live } = await db.from("people").insert(PERSON).select().single();
    const pid = live.id;
    const { execSync } = await import("node:child_process");
    execSync(
      `aws amplifygen3 local db query "insert into public.calls (owner_id, person_id, status, reason, answered_at) values ('${live.owner_id}', '${pid}', 'in_progress', 'manual', now())"`,
      { stdio: "ignore" },
    );
    r = await db.from("people").update({ phone: "+2348031234567" }).eq("id", pid).select();
    note("switch number to another country mid-call", (r.data?.length ?? 0) > 0, r.error ? `${r.error.code} ${r.error.message?.slice(0, 80)}` : "");
    r = await db.from("people").delete().eq("id", pid).select();
    note("delete person mid-call", (r.data?.length ?? 0) > 0, r.error ? `${r.error.code} ${r.error.message?.slice(0, 80)}` : "");
    r = await db.from("people").update({ name: "Renamed" }).eq("id", pid).select();
    note("rename person mid-call is still allowed", !(r.data?.length > 0), short(r.error));
  }

  // Account deletion then a new sign-up with the same email.
  const del = await db.rpc("delete_my_account");
  note("delete own account", false, short(del.error));
}
const broke = results.filter((r) => r.broke).length;
console.log(`\n${broke} broke of ${results.length}`);
process.exit(broke ? 1 : 0);
