"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { newToken, scopes, seal, vaultReady } from "@beacon/core/build/vault";
import { appUrl, IntegrationKind, prisma, webhookEvents, type WebhookEvent } from "@beacon/db";
import { allowed, audit, denied, findWebsite, refreshed, unavailable, type Workspace } from "@/lib/workspace";

const https = z.url({ protocol: /^https$/, error: "Enter an address that starts with https://." });
const localHttp = z.url({ protocol: /^https?$/, error: "Enter a full address." });
const address = process.env.NODE_ENV === "production" ? https : localHttp;
const optionalAddress = z.union([z.literal("").transform(() => undefined), address]);
const repository = z.string().trim().regex(/^[\w.-]+(\/[\w.-]+)+$/, "Enter the project as owner/name.");
const token = z.string().trim().min(8, "Enter an access token.").max(4000);

const forms = {
  SLACK: z.object({ secret: address }),
  WEBHOOK: z.object({ url: address }),
  GITHUB: z.object({ project: repository, url: optionalAddress, secret: token }),
  GITLAB: z.object({ project: repository, url: optionalAddress, secret: token }),
  JIRA: z.object({
    url: address, email: z.email("Enter the email of the token’s owner."),
    project: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z\d_]+$/, "Enter the project key, like WEB."),
    issueType: z.string().trim().max(60).optional().transform((value) => value || undefined),
    secret: token,
  }),
  LINEAR: z.object({ project: z.string().trim().toUpperCase().regex(/^[A-Z\d]+$/, "Enter the team key, like ENG."), url: optionalAddress, secret: token }),
} satisfies Record<IntegrationKind, z.ZodType>;
const names = { SLACK: "Slack", WEBHOOK: "Webhook", GITHUB: "GitHub", GITLAB: "GitLab", JIRA: "Jira", LINEAR: "Linear" };

/** A webhook answers with its signing secret, which is shown once. */
export async function addIntegration(kind: IntegrationKind, form: FormData): Promise<{ error: string } | { error: null; secret?: string }> {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  if (!Object.hasOwn(forms, kind)) return unavailable;
  if (!vaultReady()) return { error: "Beacon can’t store credentials yet. Set BEACON_VAULT_KEY on this server." };
  const get = (key: string) => String(form.get(key) ?? "").trim();
  const parsed = forms[kind].safeParse({
    url: get("url").replace(/\/$/, ""), project: get("project"), email: get("email"), issueType: get("issueType"), secret: get("secret"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const website = get("website") && get("website") !== "all" ? await findWebsite(workspace, get("website")) : null;
  if ((get("website") !== "all" && get("website") && !website) || (workspace.restricted && !website)) return { error: "Choose a website." };
  const events = form.getAll("events").filter((event): event is WebhookEvent => typeof event === "string" && Object.hasOwn(webhookEvents, event));
  if (kind === "WEBHOOK" && !events.length) return { error: "Choose at least one event." };
  const { secret: given, ...config } = parsed.data as { secret?: string } & Record<string, string | undefined>;
  const secret = given ?? newToken("whsec_").token;
  const id = randomUUID();
  const name = get("name").slice(0, 60) || (config.project ? `${names[kind]} ${config.project}` : names[kind]);
  await prisma.integration.create({
    data: {
      id, organizationId: workspace.organization.id, projectId: website?.id, kind, name,
      config: JSON.parse(JSON.stringify(config)), secret: seal(secret, scopes.integration(id)), events,
    },
  });
  await audit(workspace, "Added integration", name, website?.id);
  refreshed();
  return { error: null, secret: given ? undefined : secret };
}

const find = (workspace: Workspace, id: string) =>
  prisma.integration.findFirst({
    where: { id, organizationId: workspace.organization.id, ...(workspace.restricted ? { project: workspace.projectWhere } : {}) },
  });

export async function setIntegrationEnabled(id: string, enabled: boolean) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const integration = await find(workspace, id);
  if (!integration) return unavailable;
  await prisma.integration.update({ where: { id }, data: { enabled: !!enabled, lastError: null } });
  await audit(workspace, enabled ? "Turned on integration" : "Turned off integration", integration.name, integration.projectId);
  return refreshed();
}

/** Sends a sample through the same path as real messages. */
export async function testIntegration(id: string) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const integration = await find(workspace, id);
  if (!integration || (integration.kind !== "SLACK" && integration.kind !== "WEBHOOK")) return unavailable;
  await prisma.delivery.create({
    data: {
      organizationId: workspace.organization.id, kind: "integration", target: id,
      payload:
        integration.kind === "SLACK"
          ? { title: "Beacon is connected", lines: [{ text: "Alerts for your websites will arrive here." }], action: { label: "Open Beacon", url: appUrl() } }
          : { event: "test", createdAt: new Date().toISOString(), data: { message: "Beacon is connected" } },
    },
  });
  return refreshed();
}

export async function removeIntegration(id: string) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const integration = await find(workspace, id);
  if (!integration) return unavailable;
  await prisma.integration.delete({ where: { id } });
  await audit(workspace, "Removed integration", integration.name, integration.projectId);
  return refreshed();
}

/* ---------- API keys ---------- */

export async function createApiKey(form: FormData): Promise<{ error: string } | { error: null; key: string }> {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const name = String(form.get("name") ?? "").trim();
  if (!name || name.length > 60) return { error: "Enter a name of up to 60 characters, like GitHub Actions." };
  const chosen = String(form.get("website") ?? "all");
  const website = chosen === "all" ? null : await findWebsite(workspace, chosen);
  if ((chosen !== "all" || workspace.restricted) && !website) return { error: "Choose a website." };
  const { token: key, hash } = newToken("bcn_");
  await prisma.apiKey.create({
    data: {
      organizationId: workspace.organization.id, name, hash, hint: key.slice(-4), projectId: website?.id,
      readOnly: form.get("access") === "read", createdBy: workspace.user.name || workspace.user.email,
    },
  });
  await audit(workspace, "Created API key", name, website?.id);
  refreshed();
  return { error: null, key };
}

export async function revokeApiKey(id: string) {
  const workspace = await allowed("secrets");
  if (!workspace) return denied;
  const key = await prisma.apiKey.findFirst({ where: { id, organizationId: workspace.organization.id } });
  if (!key || (workspace.restricted && !(key.projectId && workspace.canUse(key.projectId)))) return unavailable;
  await prisma.apiKey.delete({ where: { id } });
  await audit(workspace, "Revoked API key", key.name, key.projectId);
  return refreshed();
}
