"use server";

import { redirect } from "next/navigation";
import { appUrl, prisma } from "@beacon/db";
import { billingReady, priceFor, stripe } from "@/lib/billing";
import { allowed, denied } from "@/lib/workspace";

const failed = { error: "Stripe didn’t respond. Nothing changed. Try again in a minute." };

/** Card details are only ever entered on Stripe's own page. */
export async function startCheckout(plan: "PRO" | "TEAM") {
  const workspace = await allowed("billing");
  if (!workspace) return denied;
  if (!billingReady || (plan !== "PRO" && plan !== "TEAM")) return { error: "Billing isn’t set up on this Beacon." };
  const { organization, user } = workspace;
  if (organization.stripeSubscriptionId) return openPortal();
  let url: string;
  try {
    let customer = organization.stripeCustomerId;
    if (!customer) {
      customer = (await stripe<{ id: string }>("customers", { email: user.email, name: organization.name, "metadata[organization]": organization.id })).id;
      await prisma.organization.update({ where: { id: organization.id }, data: { stripeCustomerId: customer } });
    }
    const session = await stripe<{ url: string }>("checkout/sessions", {
      mode: "subscription", customer,
      "line_items[0][price]": priceFor(plan), "line_items[0][quantity]": "1",
      success_url: appUrl() + "/billing?done=1", cancel_url: appUrl() + "/billing",
      allow_promotion_codes: "true",
      "subscription_data[metadata][organization]": organization.id,
    });
    url = session.url;
  } catch {
    return failed;
  }
  redirect(url);
}

export async function openPortal() {
  const workspace = await allowed("billing");
  if (!workspace) return denied;
  const customer = workspace.organization.stripeCustomerId;
  if (!billingReady || !customer) return { error: "There’s no subscription to manage yet." };
  let url: string;
  try {
    url = (await stripe<{ url: string }>("billing_portal/sessions", { customer, return_url: appUrl() + "/billing" })).url;
  } catch {
    return failed;
  }
  redirect(url);
}
