import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { planEvent, verifyStripeSignature } from "../src/billing.ts";

const PACKS = [
  { id: "p25", credits: 25, price_cents: 500, link_id: "plink_ours" },
  { id: "p50", credits: 50, price_cents: 1000, link_id: null },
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

test("checkouts count only for our links, with credits from our packs", () => {
  const session = (o: Record<string, unknown>) => ({
    id: "evt",
    type: "checkout.session.completed",
    data: { object: { id: "cs_1", payment_status: "paid", amount_total: 500, payment_intent: "pi_1", ...o } },
  });
  assert.equal(planEvent(session({ payment_link: "plink_halal" }), PACKS).kind, "ignore");
  assert.equal(planEvent(session({ payment_link: null }), PACKS).kind, "ignore");
  assert.equal(planEvent(session({ payment_link: "plink_ours", payment_status: "unpaid" }), PACKS).kind, "ignore");
  assert.deepEqual(
    planEvent(
      session({ payment_link: "plink_ours", client_reference_id: "user1", metadata: { credits: "9999" }, customer_details: { email: "a@b.com" } }),
      PACKS,
    ),
    { kind: "payment", session: "cs_1", owner: "user1", email: "a@b.com", credits: 25, amountCents: 500, intent: "pi_1" },
  );
});

test("refunds carry the running total; disputes the whole charge", () => {
  const refund = planEvent(
    { id: "e", type: "charge.refunded", data: { object: { id: "ch_1", payment_intent: "pi_1", amount_refunded: 250 } } },
    PACKS,
  );
  assert.deepEqual(refund, { kind: "reversal", reversal: "refund", ref: "ch_1:250", intent: "pi_1", refundedCents: 250 });
  const dispute = planEvent(
    { id: "e", type: "charge.dispute.created", data: { object: { id: "dp_1", payment_intent: "pi_1", amount: 500 } } },
    PACKS,
  );
  assert.equal(dispute.kind, "reversal");
  assert.equal(planEvent({ id: "e", type: "invoice.paid", data: { object: {} } }, PACKS).kind, "ignore");
});
