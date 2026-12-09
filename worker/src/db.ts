import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import type { Call, Person } from "../../src/lib/types.ts";
import { env } from "./env.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let client: ReturnType<typeof createClient<any>> | undefined;

/** service_role client: signed with the Lambda's IAM role (amplifygen3:Connect), bypasses RLS. */
export function db() {
  client ??= createClient(env.backendUrl, { awsCredentialsProvider: fromNodeProviderChain() });
  return client;
}

export async function getCall(id: string): Promise<Call | null> {
  const { data, error } = await db().from("calls").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`getCall: ${error.message}`);
  return data as Call | null;
}

export async function getPerson(id: string): Promise<Person | null> {
  const { data, error } = await db().from("people").select("*").eq("id", id).maybeSingle();
  if (error) throw new Error(`getPerson: ${error.message}`);
  return data as Person | null;
}

/** Updates a call only while it is in one of `from` statuses; returns the row, or null if another step moved it. */
export async function moveCall(id: string, from: Call["status"][], patch: Partial<Call>): Promise<Call | null> {
  const { data, error } = await db()
    .from("calls")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id)
    .in("status", from)
    .select()
    .maybeSingle();
  if (error) throw new Error(`moveCall: ${error.message}`);
  return data as Call | null;
}

export async function patchCall(id: string, patch: Partial<Call>) {
  const { error } = await db()
    .from("calls")
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(`patchCall: ${error.message}`);
}
