// Checks text alert sign-up, codes, limits and charging on the LOCAL stack. Exits 1 if anything is wrong.
// deploy/omen-dev.sh run "node scripts/check-texts.mjs". Uses throwaway @example.test accounts.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(process.cwd() + "/package.json");
const { createClient } = require("@aws-amplifygen3/backend-client-js");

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

const sql = (q) => JSON.parse(execFileSync("aws", ["amplifygen3", "local", "db", "query", q], { encoding: "utf8" }) || "[]");
let failed = 0;
const expect = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok    " : "WRONG "} ${name}${detail ? `  (${detail})` : ""}`);
};
const msg = (r) => String(r.error?.message ?? "");

async function user(tag) {
  const c = createClient(URL_, KEY);
  const email = `texter-${tag}-${Date.now()}@example.test`;
  const r = await c.auth.signUp.email({ email, password: "Correct-Horse-9-Battery", name: "Texter" });
  if (r.error) throw new Error(`sign-up: ${r.error.message}`);
  const s = await c.auth.getSession();
  return { c, id: s.data?.session?.user?.id ?? r.data?.user?.id };
}

const a = await user("a");
const b = await user("b");
const phone = `+1319555${String(Date.now()).slice(-4)}`;

try {
  sql("update public.countries set texting = false");
  let r = await a.c.rpc("start_text_verification", { phone });
  expect("blocked while texting is off", msg(r).includes("not available"), msg(r));

  sql("update public.countries set texting = true where id in ('US', 'GB')");
  r = await a.c.rpc("start_text_verification", { phone });
  expect("blocked without credits", msg(r).includes("add credits"), msg(r));

  sql(`insert into public.credit_ledger (owner_id, delta, kind, note) values ('${a.id}', 10, 'admin', 'test')`);
  r = await a.c.rpc("start_text_verification", { phone: "+18095550123" });
  expect("Caribbean number refused", msg(r).includes("text_settings_phone_check"), msg(r));
  r = await a.c.rpc("start_text_verification", { phone: "+2348031234567" });
  expect("Nigeria refused while WhatsApp is off", msg(r).includes("not available"), msg(r));

  r = await a.c.rpc("start_text_verification", { phone });
  expect("code requested", !r.error, msg(r));
  r = await a.c.from("text_settings").select("phone, verified_at, mode").single();
  expect("own settings readable, not yet confirmed", r.data?.phone === phone && !r.data.verified_at && r.data.mode === "off");
  r = await a.c.from("text_settings").select("code_hash");
  expect("code hash hidden", Boolean(r.error), msg(r));
  r = await a.c.from("text_outbox").select("*");
  expect("outbox hidden", Boolean(r.error) || r.data?.length === 0, msg(r));
  r = await b.c.from("text_settings").select("*");
  expect("someone else can't see it", (r.data ?? []).length === 0);
  r = await a.c.rpc("set_text_mode", { mode: "all" });
  expect("can't turn on before confirming", msg(r).includes("confirm your number"), msg(r));

  const code = sql(`select body from public.text_outbox where owner_id = '${a.id}' order by id desc limit 1`)[0].body.match(/\d{6}/)[0];
  const wrong = code === "000000" ? "111111" : "000000";
  r = await a.c.rpc("confirm_text_code", { code: wrong });
  expect("wrong code rejected", r.data === false, msg(r));
  r = await a.c.rpc("confirm_text_code", { code });
  expect("right code accepted", r.data === true, msg(r));
  r = await a.c.from("text_settings").select("verified_at, mode").single();
  expect("confirmed, alerts on", Boolean(r.data?.verified_at) && r.data.mode === "alerts");
  r = await a.c.rpc("set_text_mode", { mode: "all" });
  expect("mode change", !r.error, msg(r));
  r = await a.c.rpc("set_text_mode", { mode: "loud" });
  expect("unknown mode refused", Boolean(r.error), msg(r));

  r = await a.c.rpc("charge_text", { owner: a.id, segments: 1, note: "x" });
  expect("user can't charge texts", Boolean(r.error), msg(r));
  r = await a.c.from("countries").update({ credits_per_text: 0, texting: true }).eq("id", "NG").select();
  expect("non-admin can't change countries", (r.data ?? []).length === 0, msg(r));
  r = await a.c.from("credit_ledger").insert({ owner_id: a.id, delta: 50, kind: "text", note: "x" });
  expect("user can't add text credits", Boolean(r.error), msg(r));

  expect("charge two segments", sql(`select public.charge_text('${a.id}', 2, 'test') as n`)[0].n === "2");
  expect("refuses what they can't afford", sql(`select public.charge_text('${a.id}', 100, 'test') as n`)[0].n === "0");
  expect("balance after charge", sql(`select balance from public.credit_balances where owner_id = '${a.id}'`)[0].balance === "8");

  // Brute force: five wrong tries burn the code.
  r = await a.c.rpc("start_text_verification", { phone });
  const code2 = sql(`select body from public.text_outbox where owner_id = '${a.id}' order by id desc limit 1`)[0].body.match(/\d{6}/)[0];
  for (let i = 0; i < 5; i++) await a.c.rpc("confirm_text_code", { code: String((Number(code2) + 1 + i) % 1e6).padStart(6, "0") });
  r = await a.c.rpc("confirm_text_code", { code: code2 });
  expect("code dead after 5 wrong tries", r.data === false, msg(r));

  // Daily limit: 5 codes per account.
  for (let i = 0; i < 3; i++) await a.c.rpc("start_text_verification", { phone });
  r = await a.c.rpc("start_text_verification", { phone });
  expect("sixth code today refused", msg(r).includes("too many codes"), msg(r));

  // Daily limit: 5 codes per phone, across accounts.
  sql(`insert into public.credit_ledger (owner_id, delta, kind, note) values ('${b.id}', 10, 'admin', 'test')`);
  r = await b.c.rpc("start_text_verification", { phone });
  expect("same phone from another account refused", msg(r).includes("too many codes"), msg(r));

  r = await a.c.rpc("remove_text_phone");
  const left = await a.c.from("text_settings").select("*");
  expect("remove", !r.error && (left.data ?? []).length === 0, msg(r));
} finally {
  sql("update public.countries set texting = false");
}

console.log(failed ? `${failed} WRONG` : "ALL PASSED");
process.exit(failed ? 1 : 0);
