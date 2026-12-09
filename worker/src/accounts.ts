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
  }
}
