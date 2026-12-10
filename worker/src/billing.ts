import { createHmac, timingSafeEqual } from "node:crypto";
import { trackServer } from "./analytics.ts";
import { db } from "./db.ts";

type Pack = { id: string; credits: number; price_cents: number; link_id: string | null };

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };

export type BillingAction =
  | { kind: "ignore"; why: string }
  | {
      kind: "payment";
      session: string;
      owner: string | null;
      email: string | null;
      credits: number;
      amountCents: number;
      intent: string | null;
    }
  | { kind: "reversal"; reversal: "refund" | "dispute"; ref: string; intent: string; refundedCents: number };

/** Stripe's v1 signature: HMAC-SHA256 of "timestamp.body", within five minutes. */
export function verifyStripeSignature(body: string, header: string, secret: string, now = Date.now() / 1000): boolean {
  let stamp = "";
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const [key, value] = part.split("=", 2);
    if (key === "t") stamp = value ?? "";
    if (key === "v1" && value) signatures.push(value);
  }
  if (!stamp || !signatures.length || Math.abs(now - Number(stamp)) > 300) return false;
  const expected = Buffer.from(createHmac("sha256", secret).update(`${stamp}.${body}`).digest("hex"));
  return signatures.some((s) => s.length === expected.length && timingSafeEqual(Buffer.from(s), expected));
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/** What an event means for credits. Other apps share this Stripe account, so only our payment links count. */
export function planEvent(event: StripeEvent, packs: Pack[]): BillingAction {
  const o = event.data.object;
  if (event.type === "checkout.session.completed") {
    const pack = packs.find((p) => p.link_id && p.link_id === o.payment_link);
    if (!pack) return { kind: "ignore", why: "not a CheckIn Call payment link" };
    if (o.payment_status !== "paid") return { kind: "ignore", why: `payment ${String(o.payment_status)}` };
    const details = (o.customer_details ?? {}) as { email?: string };
    return {
      kind: "payment",
      session: String(o.id),
      owner: str(o.client_reference_id),
      email: str(details.email) ?? str(o.customer_email),
      credits: pack.credits,
      amountCents: typeof o.amount_total === "number" ? o.amount_total : pack.price_cents,
      intent: str(o.payment_intent),
    };
  }
  if (event.type === "charge.refunded") {
    const intent = str(o.payment_intent);
    if (!intent) return { kind: "ignore", why: "no payment intent" };
    const refunded = Number(o.amount_refunded ?? 0);
    return { kind: "reversal", reversal: "refund", ref: `${String(o.id)}:${refunded}`, intent, refundedCents: refunded };
  }
  if (event.type === "charge.dispute.created") {
    const intent = str(o.payment_intent);
    if (!intent) return { kind: "ignore", why: "no payment intent" };
    return { kind: "reversal", reversal: "dispute", ref: String(o.id), intent, refundedCents: Number(o.amount ?? 0) };
  }
  return { kind: "ignore", why: `event ${event.type}` };
}

/** An email matches an owner only when exactly one account has it. */
async function ownerByEmail(email: string | null): Promise<string | null> {
  if (!email) return null;
  const { data } = await db().from("accounts").select("user_id").eq("email", email.trim().toLowerCase()).limit(2);
  return data?.length === 1 ? (data[0] as { user_id: string }).user_id : null;
}

async function apply(action: BillingAction): Promise<string> {
  if (action.kind === "ignore") return `ignored: ${action.why}`;
  if (action.kind === "payment") {
    const owner = action.owner ?? (await ownerByEmail(action.email));
    const { data, error } = await db().rpc("record_payment", {
      session_ref: action.session,
      owner,
      email: action.email,
      credits: action.credits,
      amount_cents: action.amountCents,
      intent: action.intent,
    });
    if (error) throw new Error(`record_payment: ${error.message}`);
    await trackServer("Payment received", {
      credits: action.credits,
      revenue: action.amountCents / 100,
      currency: "USD",
      matched: Boolean(owner),
    });
    return String(data);
  }
  const { data, error } = await db().rpc("record_reversal", {
    reversal: action.reversal,
    ref: action.ref,
    intent: action.intent,
    refunded_cents: action.refundedCents,
  });
  if (error) throw new Error(`record_reversal: ${error.message}`);
  await trackServer("Payment reversed", { refunded: action.refundedCents / 100, currency: "USD" });
  return `took back ${data}`;
}

type UrlEvent = { body?: string; isBase64Encoded?: boolean; headers?: Record<string, string | undefined> };

const reply = (statusCode: number, message: string) => ({
  statusCode,
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ message }),
});

/** The Stripe webhook, behind a Lambda function URL. */
export async function billingHandler(event: UrlEvent) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return reply(500, "not configured");
  const body = event.isBase64Encoded ? Buffer.from(event.body ?? "", "base64").toString("utf8") : (event.body ?? "");
  const signature = event.headers?.["stripe-signature"] ?? "";
  if (!verifyStripeSignature(body, signature, secret)) return reply(400, "bad signature");

  const stripeEvent = JSON.parse(body) as StripeEvent;
  const { data, error } = await db().from("billing_settings").select("packs").maybeSingle();
  if (error || !data) return reply(500, "settings unavailable");
  try {
    const result = await apply(planEvent(stripeEvent, (data as { packs: Pack[] }).packs));
    console.log("stripe", stripeEvent.type, stripeEvent.id, result);
    return reply(200, result);
  } catch (e) {
    console.error("stripe", stripeEvent.type, stripeEvent.id, e);
    return reply(500, "try again");
  }
}
