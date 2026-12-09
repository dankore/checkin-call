import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { db } from "./db.ts";
import { env } from "./env.ts";

let admin: ReturnType<typeof createServerAdmin> | undefined;

function authAdmin() {
  admin ??= createServerAdmin({
    baseUrl: `${env.backendUrl.replace(/\/+$/, "")}/auth`,
    awsCredentialsProvider: fromNodeProviderChain(),
  });
  return admin;
}

/** Removes the sign-ins of accounts whose owners asked to delete them; their data is already gone. */
export async function removeDeletedAccounts() {
  const { data, error } = await db().from("account_deletions").select("user_id").limit(20);
  if (error) throw new Error(`account_deletions: ${error.message}`);
  for (const { user_id } of data as { user_id: string }[]) {
    const result = await authAdmin().deleteUser({ userId: user_id });
    if (result.error && result.error.status !== 404) {
      console.error(`deleteUser ${user_id}: ${result.error.message}`);
      continue;
    }
    await db().from("account_deletions").delete().eq("user_id", user_id);
    await db().from("accounts").delete().eq("user_id", user_id);
  }
}

const PAGE = 100;

/** Copies every account's email and name into public.accounts, where admins can list them. */
export async function syncAccounts() {
  const started = new Date().toISOString();
  const rows: Record<string, unknown>[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await authAdmin().listUsers({ limit: PAGE, offset, sortBy: "email" });
    if (error) throw new Error(`listUsers: ${error.message}`);
    for (const u of data.users) {
      rows.push({
        user_id: u.id,
        email: u.email ?? "",
        name: u.name || null,
        image: u.image ?? null,
        email_verified: Boolean(u.emailVerified),
        banned: Boolean(u.banned),
        created_at: u.createdAt ?? null,
        synced_at: started,
      });
    }
    if (data.users.length < PAGE || offset + PAGE >= data.total) break;
  }
  if (rows.length) {
    const { error } = await db().from("accounts").upsert(rows, { onConflict: "user_id" });
    if (error) throw new Error(`accounts: ${error.message}`);
  }
  const { error } = await db().from("accounts").delete().lt("synced_at", started);
  if (error) throw new Error(`accounts cleanup: ${error.message}`);
}
