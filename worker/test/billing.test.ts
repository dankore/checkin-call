import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { planEvent, verifyStripeSignature } from "../src/billing.ts";

const PLANS = [
  {
    id: "weekly",
    name: "Weekly",
    calls: 5,
    price_cents: 199,
    price_id: "price_weekly",
    link_id: "plink_ours",
  },
  {
    id: "regular",
    name: "Regular",
    calls: 14,
    price_cents: 399,
    price_id: "price_regular",
    link_id: null,
  },
];

const sign = (body: string, secret: string, t: number) =>
  `t=${t},v1=${createHmac("sha256", secret).update(`${t}.${body}`).digest("hex")}`;

test("stripe signatures: right secret and fresh only", () => {
  const body = '{"id":"evt_1"}';
  const now = 1_800_000_000;
  assert.ok(verifyStripeSignature(body, sign(body, "whsec_a", now), "whsec_a", now));
  assert.ok(!verifyStripeSignature(body, sign(body, "whsec_b", now), "whsec_a", now));
  assert.ok(!verifyStripeSignature(body + " ", sign(body, "whsec_a", now), "whsec_a", now));
  assert.ok(!verifyStripeSignature(body, sign(body, "whsec_a", now - 600), "whsec_a", now));
  assert.ok(!verifyStripeSignature(body, "", "whsec_a", now));
});

test("subscription checkouts count only for our links", () => {
  const session = (o: Record<string, unknown>) => ({
    id: "evt",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_1",
        mode: "subscription",
        payment_status: "paid",
        amount_total: 199,
        subscription: "sub_1",
        customer: "cus_1",
        ...o,
      },
    },
  });
  assert.equal(planEvent(session({ payment_link: "plink_halal" }), PLANS).kind, "ignore");
  assert.equal(planEvent(session({ payment_link: null }), PLANS).kind, "ignore");
  assert.equal(planEvent(session({ payment_link: "plink_ours", payment_status: "unpaid" }), PLANS).kind, "ignore");
  const got = planEvent(
    session({
      payment_link: "plink_ours",
      client_reference_id: "user1",
      customer_details: { email: "a@b.com" },
    }),
    PLANS,
  );
  assert.equal(got.kind, "subscribe");
  if (got.kind === "subscribe") {
    assert.equal(got.owner, "user1");
    assert.equal(got.planId, "weekly");
    assert.equal(got.calls, 5);
    assert.equal(got.subscriptionId, "sub_1");
  }
});

test("invoice renewals refill from our price ids; first invoice is ignored", () => {
  const first = planEvent(
    {
      id: "e",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_1",
          billing_reason: "subscription_create",
          amount_paid: 199,
          lines: { data: [{ price: { id: "price_weekly" }, period: { start: 1, end: 2 } }] },
        },
      },
    },
    PLANS,
  );
  assert.equal(first.kind, "ignore");

  const renew = planEvent(
    {
      id: "e",
      type: "invoice.paid",
      data: {
        object: {
          id: "in_2",
          billing_reason: "subscription_cycle",
          amount_paid: 399,
          customer: "cus_1",
          subscription: "sub_1",
          customer_email: "a@b.com",
          lines: { data: [{ price: { id: "price_regular" }, period: { start: 10, end: 20 } }] },
        },
      },
    },
    PLANS,
  );
  assert.equal(renew.kind, "subscribe");
  if (renew.kind === "subscribe") {
    assert.equal(renew.planId, "regular");
    assert.equal(renew.calls, 14);
    assert.equal(renew.ref, "in:in_2");
    assert.equal(renew.periodStart, 10);
  }
  assert.equal(planEvent({ id: "e", type: "invoice.paid", data: { object: { billing_reason: "subscription_cycle", lines: { data: [{ price: { id: "price_other" } }] } } } }, PLANS).kind, "ignore");
});

test("subscription cancel and refunds", () => {
  const canceled = planEvent(
    { id: "e", type: "customer.subscription.deleted", data: { object: { id: "sub_1", metadata: { owner: "user1" } } } },
    PLANS,
  );
  assert.deepEqual(canceled, { kind: "cancel", ref: "sub-del:sub_1", owner: "user1", subscriptionId: "sub_1" });

  const refund = planEvent(
    { id: "e", type: "charge.refunded", data: { object: { id: "ch_1", payment_intent: "pi_1", amount_refunded: 199 } } },
    PLANS,
  );
  assert.deepEqual(refund, { kind: "reversal", reversal: "refund", ref: "ch_1:199", intent: "pi_1", refundedCents: 199 });
});
