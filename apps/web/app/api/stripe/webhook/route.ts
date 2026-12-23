import { prisma } from "@beacon/db";
import { billingReady, prices, stripe, verifyStripe } from "@/lib/billing";

type Subscription = {
  id: string; customer: string; status: string;
  cancel_at_period_end: boolean; cancel_at: number | null; current_period_end?: number;
  items: { data: { price: { id: string }; current_period_end?: number }[] };
};
// Stripe retries failed cards for a while, so past_due keeps its plan.
const paid = ["active", "trialing", "past_due"];

export async function POST(request: Request) {
  if (!billingReady) return new Response("Billing isn’t set up", { status: 404 });
  const body = await request.text();
  if (!verifyStripe(body, request.headers.get("stripe-signature")))
    return new Response("Invalid signature", { status: 400 });
  const event = JSON.parse(body) as { type: string; data: { object: { id: string } } };
  if (!event.type.startsWith("customer.subscription.")) return Response.json({ received: true });

  // Events can arrive out of order, so ask Stripe for the current state.
  const subscription = await stripe<Subscription>("subscriptions/" + encodeURIComponent(event.data.object.id));
  const organization = await prisma.organization.findUnique({ where: { stripeCustomerId: subscription.customer } });
  if (!organization) return Response.json({ received: true });
  const item = subscription.items.data.find(({ price }) => prices[price.id]);
  const plan = item && prices[item.price.id];
  if (plan && paid.includes(subscription.status)) {
    const end = item.current_period_end ?? subscription.current_period_end;
    await prisma.organization.update({
      where: { id: organization.id },
      data: {
        plan, stripeSubscriptionId: subscription.id,
        planRenewsAt: end ? new Date(end * 1000) : null,
        planEnding: subscription.cancel_at_period_end || subscription.cancel_at !== null,
      },
    });
  } else if (organization.stripeSubscriptionId === subscription.id) {
    await prisma.organization.update({
      where: { id: organization.id },
      data: { plan: "FREE", stripeSubscriptionId: null, planRenewsAt: null, planEnding: false },
    });
  }
  return Response.json({ received: true });
}
