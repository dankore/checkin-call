// Makes an account an admin, creating it first if it doesn't exist.
// Runs as service_role, signed with the ambient AWS credentials (needs amplifygen3:Connect).
// BACKEND_URL=https://checkin-call.backend.amplify.app ADMIN_EMAIL=... [ADMIN_NAME=...] [ADMIN_PASSWORD=...] \
//   node scripts/make-admin.mjs
// Prints a new account's password once, so it can be stored outside git.
import { randomBytes } from "node:crypto";
import { createServerAdmin } from "@aws-amplifygen3/auth-js/server";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";

const { BACKEND_URL: url, ADMIN_EMAIL, ADMIN_NAME, ADMIN_PASSWORD } = process.env;
if (!url || !ADMIN_EMAIL) throw new Error("set BACKEND_URL and ADMIN_EMAIL");
const email = ADMIN_EMAIL.trim().toLowerCase();

const credentials = fromNodeProviderChain();
const auth = createServerAdmin({ baseUrl: `${url.replace(/\/+$/, "")}/auth`, awsCredentialsProvider: credentials });

const found = await auth.listUsers({ search: { field: "email", value: email, operator: "starts_with" }, limit: 10 });
if (found.error) throw new Error(`listUsers: ${found.error.message}`);
let user = found.data.users.find((u) => u.email?.toLowerCase() === email);
let password = "";

if (!user) {
  password = ADMIN_PASSWORD || randomBytes(15).toString("base64url");
  const made = await auth.createUser({ email, password, name: ADMIN_NAME || email.split("@")[0], data: { emailVerified: true } });
  if (made.error || !made.data.user) throw new Error(`createUser: ${made.error?.message}`);
  user = made.data.user;
}

const db = createClient(url, { awsCredentialsProvider: credentials });
const { error } = await db.from("admins").upsert({ user_id: user.id }, { onConflict: "user_id" });
if (error) throw new Error(`admins: ${error.message}`);

console.log(JSON.stringify({ email, user_id: user.id, created: Boolean(password), password: password || undefined }));
