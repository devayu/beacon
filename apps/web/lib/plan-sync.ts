// What a Paddle subscription means for a workspace. The database and prices are
// passed in, so the rules can be tested without either service.
import { createHmac, timingSafeEqual } from "node:crypto";

export type PaidPlan = "PRO" | "TEAM";
export type Subscription = {
  id: string;
  status: string;
  customer_id: string;
  updated_at: string;
  next_billed_at: string | null;
  current_billing_period: { ends_at: string } | null;
  scheduled_change: { action: string; effective_at: string } | null;
  custom_data: Record<string, unknown> | null;
  items: { price: { id: string } }[];
};
export type Adjustment = {
  id: string;
  action: string;
  status: string;
  subscription_id: string | null;
  transaction_id: string;
};

type Organization = { id: string; paddleSubscriptionId: string | null };
type Where = Record<string, unknown>;
export type PlanStore = {
  organization: {
    findUnique(query: { where: { id: string } | { paddleSubscriptionId: string } }): Promise<Organization | null>;
    updateMany(query: { where: Where; data: Record<string, unknown> }): Promise<{ count: number }>;
  };
  auditEvent: {
    findFirst(query: { where: Where }): Promise<unknown>;
    create(query: { data: { organizationId: string; actor: string; action: string; target: string } }): Promise<unknown>;
  };
};

/** Checks Paddle's signature, and that the event is recent. */
export function verifyPaddle(body: string, header: string | null, secret: string | undefined, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = header.split(";").map((part) => part.split("=", 2) as [string, string | undefined]);
  const time = parts.find(([key]) => key === "ts")?.[1];
  if (!time || !(Math.abs(now / 1000 - Number(time)) <= 300)) return false;
  const expected = createHmac("sha256", secret).update(`${time}:${body}`).digest();
  return parts.some(([key, value]) => {
    const given = key === "h1" && value ? Buffer.from(value, "hex") : null;
    return !!given && given.length === expected.length && timingSafeEqual(given, expected);
  });
}

// Paddle retries failed payments for a while, so past_due keeps its plan.
export const live = ["active", "trialing", "past_due"];

export type Applied = "updated" | "ended" | "stale" | "unknown-workspace" | "unknown-price" | "duplicate";

/** Pass a subscription fresh from Paddle, not one from an event. */
export async function applySubscription(
  db: PlanStore,
  subscription: Subscription,
  prices: Record<string, PaidPlan>,
): Promise<Applied> {
  const { id, status, scheduled_change: change } = subscription;
  const named = subscription.custom_data?.organization;
  const organization =
    (await db.organization.findUnique({ where: { paddleSubscriptionId: id } })) ??
    (typeof named === "string" ? await db.organization.findUnique({ where: { id: named } }) : null);
  if (!organization) return "unknown-workspace";

  const linked = organization.paddleSubscriptionId === id;
  const planSyncedAt = new Date(subscription.updated_at);
  const where = {
    id: organization.id,
    paddleSubscriptionId: linked ? id : null,
    OR: [{ planSyncedAt: null }, { planSyncedAt: { lte: planSyncedAt } }],
  };
  if (!live.includes(status)) {
    if (!linked) return "stale";
    const { count } = await db.organization.updateMany({
      where,
      data: { plan: "FREE", paddleSubscriptionId: null, planRenewsAt: null, planEnding: false, planPastDue: false, planSyncedAt },
    });
    return count ? "ended" : "stale";
  }
  if (!linked && organization.paddleSubscriptionId) return "duplicate";

  const plan = subscription.items.map(({ price }) => prices[price.id]).find(Boolean);
  // Someone is paying for something we don't recognise. Never take a plan away for that.
  if (!plan && !linked) return "unknown-price";
  const end = change?.effective_at ?? subscription.next_billed_at ?? subscription.current_billing_period?.ends_at;
  const { count } = await db.organization.updateMany({
    where,
    data: {
      ...(plan ? { plan } : {}),
      paddleCustomerId: subscription.customer_id,
      paddleSubscriptionId: id,
      planRenewsAt: end ? new Date(end) : null,
      planEnding: change !== null && change.action !== "resume",
      planPastDue: status === "past_due",
      planSyncedAt,
    },
  });
  if (!count) return "stale";
  return plan ? "updated" : "unknown-price";
}

const actions: Record<string, string> = {
  refund: "Payment refunded",
  chargeback: "Payment disputed",
  chargeback_warning: "Payment dispute warning",
};

/** Notes a refund or dispute in the activity log. Access is a person's decision. */
export async function recordAdjustment(db: PlanStore, adjustment: Adjustment) {
  const action = actions[adjustment.action];
  if (!action || !adjustment.subscription_id) return false;
  if (adjustment.action === "refund" && adjustment.status !== "approved") return false;
  const organization = await db.organization.findUnique({ where: { paddleSubscriptionId: adjustment.subscription_id } });
  if (!organization) return false;
  const event = { organizationId: organization.id, action, target: adjustment.transaction_id };
  if (await db.auditEvent.findFirst({ where: event })) return false;
  await db.auditEvent.create({ data: { ...event, actor: "Paddle" } });
  return true;
}
