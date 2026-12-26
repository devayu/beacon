"use server";

import { redirect } from "next/navigation";
import { prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import {
  billingReady, getSubscription, getTransaction, paddle, PaddleError, planStore, priceFor, prices, syncSubscription,
  type Transaction,
} from "@/lib/billing";
import { applySubscription, type PaidPlan, type Subscription } from "@/lib/plan-sync";
import { allowed, audit, denied } from "@/lib/workspace";

const failed = { error: "Paddle didn’t respond. Nothing changed. Try again in a minute." };
const notReady = { error: "Billing isn’t set up on this Beacon." };
const isPaid = (plan: unknown): plan is PaidPlan => plan === "PRO" || plan === "TEAM";

async function customerFor(user: { email: string; name: string }) {
  const find = async () => (await paddle<{ id: string }[]>("/customers?email=" + encodeURIComponent(user.email)))[0]?.id;
  const found = await find();
  if (found) return found;
  try {
    return (await paddle<{ id: string }>("/customers", { body: { email: user.email, name: user.name || null } })).id;
  } catch (error) {
    // A second click can create the customer first.
    const made = error instanceof PaddleError && error.code === "customer_already_exists" ? await find() : null;
    if (!made) throw error;
    return made;
  }
}

/** Each workspace has at most one open checkout, and Paddle lets it be paid once. */
export async function startCheckout(plan: PaidPlan) {
  const workspace = await allowed("billing");
  if (!workspace) return denied;
  if (!billingReady || !isPaid(plan)) return notReady;
  const { organization, user } = workspace;
  if (organization.paddleSubscriptionId || organization.plan === "ENTERPRISE")
    return { error: "This workspace already has a plan. Refresh to see it." };
  let to: string;
  try {
    const customer = await customerFor(user);
    const items = [{ price_id: priceFor(plan), quantity: 1 }];
    const before = organization.paddleTransactionId;
    const open = before ? await getTransaction(before) : null;
    let id = open && ["draft", "ready"].includes(open.status) ? open.id : null;
    if (open && ["billed", "paid", "completed"].includes(open.status)) {
      if (!open.subscription_id) return { error: "Your payment is still going through. Give it a minute, then refresh." };
      const applied = await syncSubscription(open.subscription_id);
      if (applied === "updated") return { error: null };
    }
    if (id) {
      const moved = open!.customer_id !== customer;
      await paddle("/transactions/" + id, {
        method: "PATCH",
        body: { items, ...(moved ? { customer_id: customer, address_id: null, business_id: null } : {}) },
      });
    } else {
      id = (await paddle<Transaction>("/transactions", {
        body: { items, customer_id: customer, custom_data: { organization: organization.id } },
      })).id;
      // If two people click at once, only the first checkout is ever shown.
      const { count } = await prisma.organization.updateMany({
        where: { id: organization.id, paddleTransactionId: before, paddleSubscriptionId: null },
        data: { paddleTransactionId: id },
      });
      if (!count) return { error: "Someone else just opened the checkout. Try again to join it." };
    }
    to = "/pay?_ptxn=" + id;
  } catch (error) {
    logger.error("[billing] checkout failed", error instanceof PaddleError ? new Error("Paddle: " + error.code) : error);
    return failed;
  }
  redirect(to);
}

async function change(run: (subscription: Subscription) => Promise<Subscription | { error: string }>, note: string) {
  const workspace = await allowed("billing");
  if (!workspace) return denied;
  const id = workspace.organization.paddleSubscriptionId;
  if (!billingReady || !id) return { error: "There’s no subscription to change yet." };
  try {
    const result = await run(await getSubscription(id));
    if ("error" in result) return result;
    await applySubscription(planStore, result, prices);
    await audit(workspace, note, workspace.organization.name);
    return { error: null };
  } catch (error) {
    if (error instanceof PaddleError && error.code === "subscription_payment_declined")
      return { error: "Your payment method didn’t allow the extra charge. Nothing changed. Update it in Manage payment, then try again." };
    logger.error("[billing] change failed", error instanceof PaddleError ? new Error("Paddle: " + error.code) : error);
    return failed;
  }
}

export async function changePlan(plan: PaidPlan) {
  if (!isPaid(plan)) return notReady;
  return change(async (subscription) => {
    if (subscription.status === "past_due") return { error: "Update your payment method first. The last payment failed." };
    if (subscription.scheduled_change) return { error: "Keep your current plan first, then change it." };
    return paddle<Subscription>("/subscriptions/" + subscription.id, {
      method: "PATCH",
      body: {
        items: [{ price_id: priceFor(plan), quantity: 1 }],
        // Moving down leaves a credit on the next payment.
        proration_billing_mode: plan === "TEAM" ? "prorated_immediately" : "prorated_next_billing_period",
        on_payment_failure: "prevent_change",
      },
    });
  }, plan === "TEAM" ? "Changed the plan to Team" : "Changed the plan to Pro");
}

export async function keepPlan() {
  return change(
    async (subscription) => paddle<Subscription>("/subscriptions/" + subscription.id, { method: "PATCH", body: { scheduled_change: null } }),
    "Kept the plan",
  );
}

/** Paddle's own page for cards, invoices and cancelling. */
export async function openPortal() {
  const workspace = await allowed("billing");
  if (!workspace) return denied;
  const { paddleCustomerId: customer, paddleSubscriptionId: id, planPastDue } = workspace.organization;
  if (!billingReady || !customer) return { error: "There’s no subscription to manage yet." };
  let url: string;
  try {
    // The page shows everything this customer pays for, including other workspaces.
    const { email } = await paddle<{ email: string }>("/customers/" + customer);
    if (email.toLowerCase() !== workspace.user.email.toLowerCase())
      return { error: `Only ${email} can open this, because they pay for the plan.` };
    const { urls } = await paddle<{
      urls: { general: { overview: string }; subscriptions: { update_subscription_payment_method: string; view_subscription: string }[] };
    }>(`/customers/${customer}/portal-sessions`, { body: { subscription_ids: id ? [id] : [] } });
    const links = urls.subscriptions?.[0];
    url = (planPastDue ? links?.update_subscription_payment_method : links?.view_subscription) ?? urls.general.overview;
  } catch (error) {
    logger.error("[billing] portal failed", error instanceof PaddleError ? new Error("Paddle: " + error.code) : error);
    return failed;
  }
  redirect(url);
}
