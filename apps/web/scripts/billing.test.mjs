import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { applySubscription, recordAdjustment, verifyPaddle } from "../lib/plan-sync.ts";

const prices = { pri_pro: "PRO", pri_team: "TEAM" };
const start = Date.parse("2026-12-23T10:00:00Z");
const at = (minutes) => new Date(start + minutes * 60_000).toISOString();

/** Only the parts of Prisma the rules use. */
function store(...organizations) {
  const rows = organizations.map((row) => ({ plan: "FREE", paddleSubscriptionId: null, planSyncedAt: null, ...row }));
  const events = [];
  const fits = (row, where) =>
    Object.entries(where).every(([key, value]) => {
      if (key === "OR") return value.some((option) => fits(row, option));
      if (value && typeof value === "object" && "lte" in value) return row[key] !== null && row[key] <= value.lte;
      return row[key] === value;
    });
  return {
    rows,
    events,
    organization: {
      findUnique: async ({ where }) => structuredClone(rows.find((row) => fits(row, where)) ?? null),
      updateMany: async ({ where, data }) => {
        const found = rows.filter((row) => fits(row, where));
        found.forEach((row) => Object.assign(row, data));
        return { count: found.length };
      },
    },
    auditEvent: {
      findFirst: async ({ where }) => events.find((row) => fits(row, where)) ?? null,
      create: async ({ data }) => events.push(data),
    },
  };
}
const subscription = (changes = {}) => ({
  id: "sub_1", status: "active", customer_id: "ctm_1", updated_at: at(0), next_billed_at: at(1000),
  current_billing_period: null, scheduled_change: null, custom_data: { organization: "a" },
  items: [{ price: { id: "pri_pro" } }], ...changes,
});

test("signature must match the body, the secret and the time", () => {
  const now = start;
  const ts = now / 1000;
  const sign = (body, secret = "s", time = ts) =>
    `ts=${time};h1=${createHmac("sha256", secret).update(`${time}:${body}`).digest("hex")}`;
  assert.equal(verifyPaddle("{}", sign("{}"), "s", now), true);
  assert.equal(verifyPaddle("{}", sign("{}").replace("h1=", "h1=00;h1="), "s", now), true);
  assert.equal(verifyPaddle("{ }", sign("{}"), "s", now), false);
  assert.equal(verifyPaddle("{}", sign("{}", "other"), "s", now), false);
  assert.equal(verifyPaddle("{}", sign("{}", "s", ts - 301), "s", now), false);
  assert.equal(verifyPaddle("{}", sign("{}", "s", "soon"), "s", now), false);
  for (const header of [null, "", "ts=1", "h1=zz", `ts=${ts};h1=`]) assert.equal(verifyPaddle("{}", header, "s", now), false);
  assert.equal(verifyPaddle("{}", sign("{}", ""), undefined, now), false);
});

test("a payment turns the plan on, and hearing about it twice changes nothing", async () => {
  const db = store({ id: "a" }, { id: "b" });
  assert.equal(await applySubscription(db, subscription(), prices), "updated");
  const once = structuredClone(db.rows);
  assert.equal(await applySubscription(db, subscription(), prices), "updated");
  assert.deepEqual(db.rows, once);
  assert.equal(db.rows[0].plan, "PRO");
  assert.equal(db.rows[0].paddleCustomerId, "ctm_1");
  assert.equal(db.rows[0].planRenewsAt.toISOString(), at(1000));
  assert.equal(db.rows[1].plan, "FREE");
});

test("an older answer can't undo a newer one", async () => {
  const db = store({ id: "a" });
  await applySubscription(db, subscription({ updated_at: at(5), items: [{ price: { id: "pri_team" } }] }), prices);
  assert.equal(await applySubscription(db, subscription({ updated_at: at(1) }), prices), "stale");
  assert.equal(await applySubscription(db, subscription({ updated_at: at(1), status: "canceled" }), prices), "stale");
  assert.equal(db.rows[0].plan, "TEAM");
});

test("a failed payment keeps the plan with a warning, and recovery clears it", async () => {
  const db = store({ id: "a" });
  await applySubscription(db, subscription(), prices);
  await applySubscription(db, subscription({ status: "past_due", updated_at: at(1) }), prices);
  assert.deepEqual([db.rows[0].plan, db.rows[0].planPastDue], ["PRO", true]);
  await applySubscription(db, subscription({ updated_at: at(2) }), prices);
  assert.equal(db.rows[0].planPastDue, false);
});

test("cancelling keeps the plan until the end date, then goes to Free", async () => {
  const db = store({ id: "a" });
  await applySubscription(db, subscription(), prices);
  await applySubscription(db, subscription({ updated_at: at(1), next_billed_at: null, scheduled_change: { action: "cancel", effective_at: at(900) } }), prices);
  assert.deepEqual([db.rows[0].plan, db.rows[0].planEnding, db.rows[0].planRenewsAt.toISOString()], ["PRO", true, at(900)]);
  assert.equal(await applySubscription(db, subscription({ updated_at: at(900), status: "canceled" }), prices), "ended");
  assert.deepEqual([db.rows[0].plan, db.rows[0].paddleSubscriptionId, db.rows[0].planEnding], ["FREE", null, false]);
  // Buying again later works.
  assert.equal(await applySubscription(db, subscription({ id: "sub_2", updated_at: at(1000) }), prices), "updated");
});

test("an unknown price never takes a plan away", async () => {
  const db = store({ id: "a" });
  const yearly = [{ price: { id: "pri_yearly" } }];
  assert.equal(await applySubscription(db, subscription({ items: yearly }), prices), "unknown-price");
  assert.equal(db.rows[0].plan, "FREE");
  await applySubscription(db, subscription(), prices);
  assert.equal(await applySubscription(db, subscription({ updated_at: at(1), items: yearly }), prices), "unknown-price");
  assert.deepEqual([db.rows[0].plan, db.rows[0].paddleSubscriptionId], ["PRO", "sub_1"]);
});

test("a second subscription can't replace or end the first", async () => {
  const db = store({ id: "a" });
  await applySubscription(db, subscription(), prices);
  const second = subscription({ id: "sub_2", updated_at: at(5), items: [{ price: { id: "pri_team" } }] });
  assert.equal(await applySubscription(db, second, prices), "duplicate");
  assert.equal(await applySubscription(db, { ...second, status: "canceled" }, prices), "stale");
  assert.deepEqual([db.rows[0].plan, db.rows[0].paddleSubscriptionId], ["PRO", "sub_1"]);
});

test("a subscription without a workspace changes nothing", async () => {
  const db = store({ id: "a" });
  for (const custom_data of [null, {}, { organization: "zz" }, { organization: { not: "" } }])
    assert.equal(await applySubscription(db, subscription({ custom_data }), prices), "unknown-workspace");
  assert.equal(db.rows[0].plan, "FREE");
});

test("refunds and disputes are noted once and leave the plan alone", async () => {
  const db = store({ id: "a" });
  await applySubscription(db, subscription(), prices);
  const refund = { id: "adj_1", action: "refund", status: "pending_approval", subscription_id: "sub_1", transaction_id: "txn_1" };
  assert.equal(await recordAdjustment(db, refund), false);
  assert.equal(await recordAdjustment(db, { ...refund, status: "approved" }), true);
  assert.equal(await recordAdjustment(db, { ...refund, status: "approved" }), false);
  assert.equal(await recordAdjustment(db, { ...refund, action: "chargeback", status: "approved" }), true);
  assert.equal(await recordAdjustment(db, { ...refund, action: "credit", status: "approved" }), false);
  assert.equal(await recordAdjustment(db, { ...refund, status: "approved", subscription_id: "sub_9" }), false);
  assert.deepEqual(db.events.map((event) => event.action), ["Payment refunded", "Payment disputed"]);
  assert.equal(db.rows[0].plan, "PRO");
});
