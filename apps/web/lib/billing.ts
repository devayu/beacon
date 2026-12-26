import "server-only";
import { prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { applySubscription, type Applied, type PaidPlan, type PlanStore, type Subscription } from "./plan-sync";

const { PADDLE_API_KEY, PADDLE_CLIENT_TOKEN, PADDLE_WEBHOOK_SECRET, PADDLE_PRICE_PRO, PADDLE_PRICE_TEAM } = process.env;
/** Plans are only limited when there's a way to upgrade. */
export const billingReady = !!(
  PADDLE_API_KEY && PADDLE_CLIENT_TOKEN && PADDLE_WEBHOOK_SECRET && PADDLE_PRICE_PRO && PADDLE_PRICE_TEAM
);
export const prices: Record<string, PaidPlan> = billingReady
  ? { [PADDLE_PRICE_PRO!]: "PRO", [PADDLE_PRICE_TEAM!]: "TEAM" }
  : {};
export const priceFor = (plan: PaidPlan) => (plan === "PRO" ? PADDLE_PRICE_PRO! : PADDLE_PRICE_TEAM!);
export const planStore = prisma as unknown as PlanStore;

const sandbox = !!PADDLE_API_KEY?.includes("_sdbx");
/** The token is made for browsers. It can open a checkout and nothing else. */
export const checkoutSetup = billingReady ? { token: PADDLE_CLIENT_TOKEN!, sandbox } : null;

export class PaddleError extends Error {
  constructor(readonly code: string, detail: string) {
    super(detail);
  }
}

export async function paddle<T>(
  path: string,
  { body, method = body ? "POST" : "GET", revalidate }: { body?: unknown; method?: string; revalidate?: number } = {},
): Promise<T> {
  const response = await fetch((sandbox ? "https://sandbox-api.paddle.com" : "https://api.paddle.com") + path, {
    method,
    headers: { Authorization: "Bearer " + PADDLE_API_KEY, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
    ...(revalidate ? { next: { revalidate } } : { cache: "no-store" as const }),
  });
  const result = await response.json();
  if (!response.ok) throw new PaddleError(result?.error?.code ?? "unknown", result?.error?.detail ?? "Paddle request failed");
  return result.data as T;
}

export const getSubscription = (id: string) => paddle<Subscription>("/subscriptions/" + encodeURIComponent(id));

/** Reads a subscription from Paddle and brings its workspace up to date. */
export async function syncSubscription(id: string): Promise<Applied> {
  const subscription = await getSubscription(id);
  let applied = await applySubscription(planStore, subscription, prices);
  if (applied === "duplicate") {
    // The one on file may have ended without us hearing about it yet.
    const organization = await prisma.organization.findUnique({ where: { id: String(subscription.custom_data?.organization) } });
    if (organization?.paddleSubscriptionId) {
      await applySubscription(planStore, await getSubscription(organization.paddleSubscriptionId), prices);
      applied = await applySubscription(planStore, subscription, prices);
    }
  }
  if (applied === "duplicate" || applied === "unknown-price" || applied === "unknown-workspace")
    logger.error(`[billing] subscription ${id} needs a look in Paddle`, new Error(applied));
  return applied;
}

export type Transaction = { id: string; status: string; customer_id: string | null; subscription_id: string | null };
export const getTransaction = (id: string) => paddle<Transaction>("/transactions/" + encodeURIComponent(id));

type Price = {
  id: string;
  unit_price: { amount: string; currency_code: string };
  unit_price_overrides: { country_codes: string[]; unit_price: { amount: string; currency_code: string } }[];
};
/** Monthly prices as shown to this country. Empty when Paddle can't be reached. */
export async function planAmounts(country: string | null): Promise<Partial<Record<PaidPlan, string>>> {
  if (!billingReady) return {};
  try {
    const found = await paddle<Price[]>("/prices?id=" + Object.keys(prices).join(","), { revalidate: 3600 });
    return Object.fromEntries(
      found.map((price) => {
        const { amount, currency_code: currency } =
          price.unit_price_overrides.find((item) => country && item.country_codes.includes(country))?.unit_price ?? price.unit_price;
        const format = new Intl.NumberFormat("en", { style: "currency", currency, trailingZeroDisplay: "stripIfInteger" });
        return [prices[price.id], format.format(Number(amount) / 10 ** format.resolvedOptions().maximumFractionDigits!)];
      }),
    );
  } catch {
    return {};
  }
}
