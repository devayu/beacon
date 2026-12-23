import type { Prisma } from "../generated/prisma";

/** Where links in emails and tickets point. */
export const appUrl = () =>
  (
    process.env.BEACON_URL ||
    process.env.BETTER_AUTH_URL ||
    (process.env.NODE_ENV === "production" ? "https://beacon.offspace.studio" : "http://localhost:3001")
  ).replace(/\/$/, "");

export type Message = {
  title: string;
  lines: { text: string; url?: string; impact?: string }[];
  /** The main link, shown as a button in email. */
  action?: { label: string; url: string };
};

export type WebhookEvent =
  | "scan.completed"
  | "scan.failed"
  | "issue.created"
  | "issue.reopened"
  | "issue.resolved"
  | "run.finished";
export const webhookEvents: Record<WebhookEvent, string> = {
  "scan.completed": "A scan finishes",
  "scan.failed": "A scan fails or can’t sign in",
  "issue.created": "A new issue is found",
  "issue.reopened": "A resolved issue comes back",
  "issue.resolved": "An issue is resolved",
  "run.finished": "A CI run passes or fails",
};

export function emailDeliveries(organizationId: string, emails: string[], message: Message) {
  return [...new Set(emails)].map((target) => ({
    organizationId,
    kind: "email",
    target,
    payload: message as unknown as Prisma.InputJsonObject,
  }));
}

/** Everyone subscribed to an event: webhooks get data, Slack gets a message. */
export async function announce(
  tx: Prisma.TransactionClient,
  where: { organizationId: string; projectId: string },
  event: WebhookEvent,
  data: Prisma.InputJsonObject,
) {
  const hooks = await tx.integration.findMany({
    where: {
      organizationId: where.organizationId,
      enabled: true,
      kind: "WEBHOOK",
      events: { has: event },
      OR: [{ projectId: null }, { projectId: where.projectId }],
    },
    select: { id: true },
  });
  if (hooks.length)
    await tx.delivery.createMany({
      data: hooks.map(({ id }) => ({
        organizationId: where.organizationId,
        kind: "integration",
        target: id,
        payload: { event, createdAt: new Date().toISOString(), data },
      })),
    });
}
