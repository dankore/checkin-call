import { createHmac, timingSafeEqual } from "node:crypto";
import { trackServer } from "./analytics.ts";
import { db } from "./db.ts";

export type Plan = {
  id: string;
  name: string;
  calls: number;
  price_cents: number;
  price_id?: string | null;
  url?: string | null;
  link_id: string | null;
};

type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };

export type BillingAction =
  | { kind: "ignore"; why: string }
  | {
      kind: "subscribe";
      ref: string;
      owner: string | null;
      email: string | null;
      planId: string;
      calls: number;
      amountCents: number;
      customerId: string | null;
      subscriptionId: string | null;
      priceId: string | null;
      periodStart: number | null;
      periodEnd: number | null;
      intent: string | null;
    }
  | {
      kind: "cancel";
      ref: string;
      owner: string | null;
      subscriptionId: string;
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
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

function planByLink(plans: Plan[], linkId: string | null): Plan | null {
  if (!linkId) return null;
  return plans.find((p) => p.link_id && p.link_id === linkId) ?? null;
}

function planByPrice(plans: Plan[], priceId: string | null): Plan | null {
  if (!priceId) return null;
  return plans.find((p) => p.price_id && p.price_id === priceId) ?? null;
}

function planFromMeta(plans: Plan[], meta: Record<string, unknown> | null | undefined): Plan | null {
  const id = str(meta?.plan);
  if (!id) return null;
  return plans.find((p) => p.id === id) ?? null;
}

/** What an event means for subscriptions. Other apps share this Stripe account, so only our links/prices count. */
export function planEvent(event: StripeEvent, plans: Plan[]): BillingAction {
  const o = event.data.object;

  if (event.type === "checkout.session.completed") {
    if (str(o.mode) && o.mode !== "subscription") {
      return { kind: "ignore", why: `checkout mode ${String(o.mode)}` };
    }
    const plan =
      planByLink(plans, str(o.payment_link)) ??
      planFromMeta(plans, o.metadata as Record<string, unknown> | undefined);
    if (!plan) return { kind: "ignore", why: "not a CheckIn Call subscription link" };
    if (o.payment_status && o.payment_status !== "paid" && o.payment_status !== "no_payment_required") {
      return { kind: "ignore", why: `payment ${String(o.payment_status)}` };
    }
    const details = (o.customer_details ?? {}) as { email?: string };
    return {
      kind: "subscribe",
      ref: `cs:${String(o.id)}`,
      owner: str(o.client_reference_id),
      email: str(details.email) ?? str(o.customer_email),
      planId: plan.id,
      calls: plan.calls,
      amountCents: typeof o.amount_total === "number" ? o.amount_total : plan.price_cents,
      customerId: str(o.customer),
      subscriptionId: str(o.subscription),
      priceId: plan.price_id ?? null,
      periodStart: null,
      periodEnd: null,
      intent: str(o.payment_intent) ?? str(o.invoice),
    };
  }

  if (event.type === "invoice.paid") {
    const billingReason = str(o.billing_reason);
    // First month is granted from checkout.session.completed; renewals refill the allowance.
    if (billingReason === "subscription_create") {
      return { kind: "ignore", why: "first invoice handled by checkout" };
    }
    const lines = (o.lines as { data?: Record<string, unknown>[] } | undefined)?.data ?? [];
    const priceId =
      str((lines[0]?.price as { id?: string } | undefined)?.id) ??
      str((lines[0]?.pricing as { price_details?: { price?: string } } | undefined)?.price_details?.price);
    const subMeta = (o.subscription_details as { metadata?: Record<string, unknown> } | undefined)?.metadata;
    const plan = planByPrice(plans, priceId) ?? planFromMeta(plans, subMeta) ?? planFromMeta(plans, o.metadata as Record<string, unknown>);
    if (!plan) return { kind: "ignore", why: "not a CheckIn Call invoice" };
    const period = (lines[0]?.period as { start?: number; end?: number } | undefined) ?? {};
    return {
      kind: "subscribe",
      ref: `in:${String(o.id)}`,
      owner: null,
      email: str(o.customer_email),
      planId: plan.id,
      calls: plan.calls,
      amountCents: typeof o.amount_paid === "number" ? o.amount_paid : plan.price_cents,
      customerId: str(o.customer),
      subscriptionId: str(o.subscription),
      priceId: plan.price_id ?? priceId,
      periodStart: num(period.start),
      periodEnd: num(period.end),
      intent: str(o.payment_intent) ?? str(o.id),
    };
  }

  if (event.type === "customer.subscription.deleted") {
    return {
      kind: "cancel",
      ref: `sub-del:${String(o.id)}`,
      owner: str((o.metadata as Record<string, unknown> | undefined)?.owner),
      subscriptionId: String(o.id),
    };
  }

  if (event.type === "customer.subscription.updated") {
    const status = str(o.status);
    if (status === "canceled" || status === "unpaid" || status === "incomplete_expired") {
      return {
        kind: "cancel",
        ref: `sub-upd:${String(o.id)}:${status}`,
        owner: str((o.metadata as Record<string, unknown> | undefined)?.owner),
        subscriptionId: String(o.id),
      };
    }
    return { kind: "ignore", why: `subscription ${status ?? "updated"}` };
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

async function ownerByCustomer(customerId: string | null): Promise<string | null> {
  if (!customerId) return null;
  const { data } = await db()
    .from("account_billing")
    .select("owner_id")
    .eq("stripe_customer_id", customerId)
    .maybeSingle();
  return (data as { owner_id?: string } | null)?.owner_id ?? null;
}

async function ownerBySubscription(subscriptionId: string | null): Promise<string | null> {
  if (!subscriptionId) return null;
  const { data } = await db()
    .from("account_billing")
    .select("owner_id")
    .eq("stripe_subscription_id", subscriptionId)
    .maybeSingle();
  return (data as { owner_id?: string } | null)?.owner_id ?? null;
}

async function apply(action: BillingAction): Promise<string> {
  if (action.kind === "ignore") return `ignored: ${action.why}`;

  if (action.kind === "subscribe") {
    const owner =
      action.owner ??
      (await ownerBySubscription(action.subscriptionId)) ??
      (await ownerByCustomer(action.customerId)) ??
      (await ownerByEmail(action.email));
    const start = action.periodStart ? new Date(action.periodStart * 1000).toISOString() : new Date().toISOString();
    const end = action.periodEnd
      ? new Date(action.periodEnd * 1000).toISOString()
      : new Date(Date.now() + 30 * 24 * 60 * 60_000).toISOString();
    const { data, error } = await db().rpc("activate_plan", {
      owner,
      plan_id: action.planId,
      calls: action.calls,
      amount_cents: action.amountCents,
      period_start: start,
      period_end: end,
      customer_id: action.customerId,
      subscription_id: action.subscriptionId,
      price_id: action.priceId,
      external_ref: action.ref,
      payment_intent: action.intent,
    });
    if (error) throw new Error(`activate_plan: ${error.message}`);
    await trackServer("Subscription activated", {
      plan: action.planId,
      calls: action.calls,
      revenue: action.amountCents / 100,
      currency: "USD",
      matched: Boolean(owner),
    });
    return String(data);
  }

  if (action.kind === "cancel") {
    const owner =
      action.owner ?? (await ownerBySubscription(action.subscriptionId));
    if (!owner) return "ignored: no owner for canceled subscription";
    const { data, error } = await db().rpc("cancel_plan", {
      owner,
      subscription_id: action.subscriptionId,
      external_ref: action.ref,
    });
    if (error) throw new Error(`cancel_plan: ${error.message}`);
    await trackServer("Subscription canceled", { subscription: action.subscriptionId });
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
  const { data, error } = await db().from("billing_settings").select("plans").maybeSingle();
  if (error || !data) return reply(500, "settings unavailable");
  try {
    const result = await apply(planEvent(stripeEvent, (data as { plans: Plan[] }).plans));
    console.log("stripe", stripeEvent.type, stripeEvent.id, result);
    return reply(200, result);
  } catch (e) {
    console.error("stripe", stripeEvent.type, stripeEvent.id, e);
    return reply(500, "try again");
  }
}
