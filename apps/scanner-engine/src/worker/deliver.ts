import { appUrl, prisma, type Delivery, type Message } from "@beacon/db";
import { criteriaFromTags } from "@beacon/core";
import { open, scopes, signPayload } from "@beacon/core/build/vault";
import { logger } from "@beacon/logger";
import { emailBody } from "../services/email";
import { trackerFor } from "../services/trackers";
import { send } from "../utils/request";

/** Trying again won't help until someone changes a setting. */
class Final extends Error {}
const waits = [1, 5, 30, 120];

async function email({ id, target, payload }: Delivery) {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.BEACON_EMAIL_FROM;
  if (!key || !from) throw new Final("Email isn’t set up on this Beacon.");
  const message = payload as unknown as Message;
  const reply = await send("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "idempotency-key": id },
    body: JSON.stringify({ from, to: [target], subject: message.title, ...emailBody(message) }),
  });
  if (reply.status >= 400 && reply.status < 500 && reply.status !== 429) throw new Final(`The email service refused it (${reply.status}).`);
  if (reply.status >= 300) throw new Error(`The email service replied with ${reply.status}.`);
}

async function integrationSecret(id: string, organizationId: string) {
  const integration = await prisma.integration.findFirst({ where: { id, organizationId } });
  if (!integration) throw new Final("The integration was removed.");
  if (!integration.enabled) throw new Final("The integration is turned off.");
  return { integration, secret: open(integration.secret, scopes.integration(id)) };
}

async function toIntegration({ id, target, organizationId, payload }: Delivery) {
  const { integration, secret } = await integrationSecret(target, organizationId);
  let reply;
  if (integration.kind === "SLACK") {
    const message = payload as unknown as Message;
    const clean = (text: string) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
    const lines = message.lines.slice(0, 20).map(({ text, url }) => (url ? `• <${url}|${clean(text).replace(/\|/g, "/")}>` : clean(text)));
    if (message.lines.length > 20) lines.push(`and ${message.lines.length - 20} more`);
    reply = await send(secret, {
      method: "POST",
      body: JSON.stringify({
        text: message.title,
        blocks: [
          { type: "section", text: { type: "mrkdwn", text: `*${clean(message.title)}*\n${lines.join("\n")}`.slice(0, 2900) } },
          ...(message.action
            ? [{ type: "actions", elements: [{ type: "button", text: { type: "plain_text", text: message.action.label }, url: message.action.url }] }]
            : []),
        ],
      }),
    });
  } else {
    const body = JSON.stringify({ id, ...(payload as object) });
    const timestamp = String(Math.floor(Date.now() / 1000));
    reply = await send((integration.config as { url: string }).url, {
      method: "POST",
      headers: {
        "beacon-id": id, "beacon-event": String((payload as { event?: string }).event), "beacon-timestamp": timestamp,
        "beacon-signature": `v1=${signPayload(secret, timestamp, body)}`,
      },
      body,
    });
  }
  if (reply.status === 404 || reply.status === 410) throw new Final(`The address no longer exists (${reply.status}).`);
  if (reply.status < 200 || reply.status >= 300) throw new Error(`The address replied with ${reply.status}.`);
}

async function ticket({ target, organizationId, kind, payload }: Delivery) {
  const row = await prisma.issueTicket.findFirst({
    where: { id: target, integration: { organizationId } },
    include: { issue: { include: { project: { select: { host: true } } } } },
  });
  if (!row) throw new Final("The ticket was removed.");
  const { integration, secret } = await integrationSecret(row.integrationId, organizationId);
  const tracker = trackerFor(integration, secret);
  if (!tracker) throw new Final("This integration doesn’t hold tickets.");
  const { issue } = row;
  const url = `${appUrl()}/issues/${issue.id}`;
  if (kind === "ticket") {
    if (row.externalId) return;
    const criteria = criteriaFromTags(issue.tags);
    const created = await tracker.create({
      title: `${issue.help} (${issue.project.host}${issue.place.startsWith("/") ? issue.place : ""})`,
      url,
      labels: ["accessibility"],
      lines: [
        issue.description, "",
        `**Where:** ${issue.project.host}${issue.place.startsWith("/") ? issue.place : `, ${issue.place}`}`,
        `**Severity:** ${issue.impact.toLowerCase()}`,
        ...(criteria.length ? [`**WCAG:** ${criteria.join(", ")}`] : []),
        `**Elements:** ${issue.count}`,
        ...(issue.selector ? [`**First element:** \`${issue.selector.replaceAll("`", "'")}\``] : []),
        ...(issue.html ? ["", "```html", issue.html.replaceAll("```", "'''"), "```"] : []),
        "", `How to fix it: ${issue.helpUrl}`,
      ],
    });
    await prisma.issueTicket.update({ where: { id: row.id }, data: { ...created, error: null } });
    await prisma.issueEvent.create({ data: { issueId: issue.id, kind: "ticket", actor: "Beacon", body: `Created ${created.key} in ${integration.name}` } });
    return;
  }
  if (!row.externalId) throw new Final("The ticket was never created.");
  const { state } = payload as { state: "open" | "closed" };
  await tracker.setState(
    row.externalId, state,
    state === "closed" ? `Beacon scanned the page again and no longer finds this. ${url}` : `Beacon found this again. ${url}`,
  );
  await prisma.issueTicket.update({ where: { id: row.id }, data: { closed: state === "closed", error: null } });
}

async function commitStatus({ target, organizationId, payload }: Delivery) {
  const { integration, secret } = await integrationSecret(target, organizationId);
  await trackerFor(integration, secret)?.setCommitStatus?.(payload as { commit: string; passed: boolean; description: string; url: string });
}

const senders: Record<string, (delivery: Delivery) => Promise<void>> = {
  email, integration: toIntegration, ticket, "ticket-state": ticket, "commit-status": commitStatus,
};

export async function deliverPending() {
  const due = await prisma.delivery.findMany({
    where: { deliveredAt: null, failedAt: null, nextAttemptAt: { lte: new Date() } },
    orderBy: { nextAttemptAt: "asc" },
    take: 20,
  });
  // A slow address holds up its own group and nobody else's.
  await Promise.all(due.map(deliver));
}

async function deliver(delivery: Delivery) {
  const { id, attempts, kind, target } = delivery;
  const claimed = await prisma.delivery.updateMany({
    where: { id, attempts, deliveredAt: null, failedAt: null },
    data: { attempts: { increment: 1 }, nextAttemptAt: new Date(Date.now() + 5 * 60_000) },
  });
  if (!claimed.count) return;
  const toHook = kind === "integration" || kind === "commit-status";
  try {
    const sender = senders[kind];
    if (!sender) throw new Final("Unknown message type.");
    await sender(delivery);
    await prisma.delivery.update({ where: { id }, data: { deliveredAt: new Date(), error: null } });
    if (toHook) await prisma.integration.updateMany({ where: { id: target }, data: { lastUsedAt: new Date(), lastError: null } });
  } catch (error) {
    // Addresses can hold secrets, so only the reason is kept.
    const reason = (error instanceof Error ? error.message : "Unknown error").replace(/https?:\/\/\S+/g, "[address]").slice(0, 300);
    const wait = waits[attempts];
    const last = error instanceof Final || wait === undefined;
    logger.warn(`Delivery ${id} (${kind}) failed: ${reason}`);
    await prisma.delivery.update({
      where: { id },
      data: last ? { failedAt: new Date(), error: reason } : { nextAttemptAt: new Date(Date.now() + wait * 60_000), error: reason },
    });
    if (toHook) await prisma.integration.updateMany({ where: { id: target }, data: { lastError: reason } });
    if (kind.startsWith("ticket")) await prisma.issueTicket.updateMany({ where: { id: target }, data: { error: reason } });
  }
}
