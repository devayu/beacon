import { billingReady, planStore, syncSubscription } from "@/lib/billing";
import { recordAdjustment, verifyPaddle, type Adjustment } from "@/lib/plan-sync";

/** An error status makes Paddle send the event again, for up to two days. */
export async function POST(request: Request) {
  if (!billingReady) return new Response("Billing isn’t set up", { status: 404 });
  const body = await request.text();
  if (!verifyPaddle(body, request.headers.get("paddle-signature"), process.env.PADDLE_WEBHOOK_SECRET))
    return new Response("Invalid signature", { status: 400 });
  const event = JSON.parse(body) as { event_type: string; data: { id: string } };
  if (event.event_type.startsWith("subscription.")) await syncSubscription(event.data.id);
  else if (event.event_type.startsWith("adjustment.")) {
    const adjustment = event.data as Adjustment;
    if (await recordAdjustment(planStore, adjustment))
      console.warn(`[billing] ${adjustment.action} on transaction ${adjustment.transaction_id}`);
  }
  return Response.json({ received: true });
}
