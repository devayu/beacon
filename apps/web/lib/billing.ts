import "server-only";
import { createHmac } from "node:crypto";
import { sameText } from "@beacon/core/build/vault";

const { STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, STRIPE_PRICE_PRO, STRIPE_PRICE_TEAM } = process.env;
/** Plans are only limited when there's a way to upgrade. */
export const billingReady = !!(STRIPE_SECRET_KEY && STRIPE_WEBHOOK_SECRET && STRIPE_PRICE_PRO && STRIPE_PRICE_TEAM);
export const prices: Record<string, "PRO" | "TEAM"> = billingReady
  ? { [STRIPE_PRICE_PRO!]: "PRO", [STRIPE_PRICE_TEAM!]: "TEAM" }
  : {};
export const priceFor = (plan: "PRO" | "TEAM") => (plan === "PRO" ? STRIPE_PRICE_PRO! : STRIPE_PRICE_TEAM!);

export async function stripe<T>(path: string, body?: Record<string, string>): Promise<T> {
  const response = await fetch("https://api.stripe.com/v1/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Authorization: "Bearer " + STRIPE_SECRET_KEY,
      ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
    },
    body: body && new URLSearchParams(body),
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result?.error?.message ?? "Stripe request failed");
  return result as T;
}

/** Checks Stripe's signature, and that the event is recent. */
export function verifyStripe(body: string, header: string | null, now = Date.now()) {
  if (!STRIPE_WEBHOOK_SECRET || !header) return false;
  const parts = header.split(",").map((part) => part.split("=", 2) as [string, string]);
  const time = parts.find(([key]) => key === "t")?.[1];
  if (!time || Math.abs(now / 1000 - Number(time)) > 300) return false;
  const expected = createHmac("sha256", STRIPE_WEBHOOK_SECRET).update(`${time}.${body}`).digest("hex");
  return parts.some(([key, value]) => key === "v1" && sameText(value, expected));
}
