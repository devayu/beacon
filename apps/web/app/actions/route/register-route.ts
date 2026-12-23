"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { matchesPath } from "@beacon/core";
import { nextScanTime, prisma, queueScans, scanPlanSelect, type Prisma } from "@beacon/db";
import { requestSite } from "@/lib/check-page";
import { generateCron } from "@/lib/cron";
import { findPages } from "@/lib/sitemap";
import { allowed, audit, denied, findWebsite, refreshed, unavailable } from "@/lib/workspace";
import {
  batchLimit,
  registerRouteSchema,
  scheduleSchema,
  type RegisterRouteFormValues,
} from "@/lib/zod-schemas";

type Discovery = Exclude<Awaited<ReturnType<typeof findPages>>, { error: string }>;
type Snapshot = Discovery &
  Pick<RegisterRouteFormValues, "name" | "type"> & { organizationId: string };

async function registered(
  projectId: string | undefined,
  urls: string[],
  db: Prisma.TransactionClient = prisma,
) {
  if (!projectId) return new Set<string>();
  const rows = await db.route.findMany({
    where: {
      projectId,
      url: {
        in: urls.flatMap((url) =>
          url === new URL(url).origin + "/" ? [url, url.slice(0, -1)] : [url],
        ),
      },
    },
    select: { url: true },
  });
  return new Set(rows.map((row) => new URL(row.url).href));
}

/** Reads a pasted list, one address or path a line. CSV files keep their
 * address in some column, so take the first cell that looks like one. */
function readList(list: string, site?: string) {
  const pages: string[] = [];
  for (const [number, line] of list.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const cells = line.split(/[,;\t]/).map((cell) => cell.trim().replace(/^"|"$/g, ""));
    const cell = cells.find((value) => /^(https?:\/\/|\/|[a-z\d-]+(\.[a-z\d-]+)+(\/|$))/i.test(value));
    if (!cell) {
      if (number === 0) continue; // A header row.
      return { error: `Line ${number + 1} isn’t an address or a path.` };
    }
    const origin = site ?? (pages[0] && new URL(pages[0]).origin);
    if (cell.startsWith("/") && !origin) return { error: "Start with a full address, like example.com/pricing." };
    const parsed = registerRouteSchema.shape.url.safeParse(cell.startsWith("/") ? origin + cell : cell);
    if (!parsed.success) return { error: `Line ${number + 1}: ${parsed.error.issues[0]!.message}` };
    if (origin && new URL(parsed.data).host !== new URL(origin).host)
      return { error: `Line ${number + 1} is on another website. Add one website at a time.` };
    pages.push(parsed.data);
  }
  const unique = [...new Set(pages)];
  if (!unique.length) return { error: "Paste at least one address." };
  if (unique.length > 1000) return { error: "Paste up to 1,000 addresses at a time." };
  return { pages: unique };
}

export async function discoverPages(
  input: RegisterRouteFormValues & { list?: string },
  websiteId?: string,
) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = websiteId === undefined ? null : await findWebsite(workspace, websiteId);
  if (websiteId !== undefined && !website) return unavailable;
  // A person limited to some websites can't add others.
  if (!website && workspace.restricted) return denied;

  let found: Discovery;
  let { name, type } = input ?? {};
  if (typeof input?.list === "string") {
    const known = website && (await prisma.route.findFirst({ where: { projectId: website.id }, select: { url: true } }));
    const read = readList(input.list, website ? (known ? new URL(known.url).origin : "https://" + website.host) : undefined);
    if ("error" in read) return { error: read.error! };
    found = {
      host: new URL(read.pages![0]!).host,
      seed: null,
      sitemapUrls: [],
      partial: false,
      pages: read.pages!.map((url) => ({ url, sitemapUrl: null })),
    };
  } else {
    const parsed = registerRouteSchema.safeParse(input);
    if (!parsed.success)
      return { error: parsed.error.issues[0]?.message ?? "Enter a valid URL." };
    const site = new URL(parsed.data.url);
    ({ name, type } = parsed.data);
    if (website && site.host !== website.host) return { error: "Choose a path on " + website.host + "." };
    const saved =
      website ??
      (await prisma.project.findFirst({
        where: { organizationId: workspace.organization.id, host: site.host },
      }));
    const result = await findPages(site, saved?.sitemapUrls ?? []);
    if ("error" in result) return result;
    found = result;
  }
  const project =
    website ??
    (await prisma.project.findFirst({
      where: { organizationId: workspace.organization.id, host: found.host },
    }));
  const pages = found.pages.filter(
    ({ url }) =>
      url === found.seed ||
      !project?.excludePaths.some((pattern) => matchesPath(new URL(url).pathname, pattern)),
  );
  const existing = await registered(project?.id, pages.map((p) => p.url));
  // The browser submits indexes into this account's discovery, never arbitrary
  // URLs, website IDs or sitemap provenance.
  const token = randomUUID();
  const snapshot: Snapshot = {
    ...found, pages, name, type, organizationId: workspace.organization.id,
  };
  await prisma.pageDiscovery.create({
    data: {
      id: token,
      userId: workspace.user.id,
      snapshot,
      expiresAt: new Date(Date.now() + 1800_000),
    },
  });
  return {
    token,
    host: found.host,
    partial: found.partial,
    sitemapUrls: found.sitemapUrls,
    listed: typeof input?.list === "string",
    pages: pages.map(({ url }, index) => ({
      index,
      url,
      existing: existing.has(url),
      entered: url === found.seed || (typeof input?.list === "string" && index < batchLimit),
    })),
  };
}

export type PageChoices = Exclude<Awaited<ReturnType<typeof discoverPages>>, { error: string }>;

const selection = z.object({
  token: z.uuid(),
  indexes: z.array(z.int().nonnegative()).min(1).max(batchLimit),
  scan: z.boolean(),
  monitoring: scheduleSchema.nullable(),
});

export async function registerPages(input: z.infer<typeof selection>) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const parsed = selection.safeParse(input);
  if (!parsed.success) return { error: "Check your page selection and scan time." };
  const { token, indexes, scan, monitoring } = parsed.data;
  const userId = workspace.user.id;
  const organizationId = workspace.organization.id;
  const saved = await prisma.pageDiscovery.findUnique({
    where: { id: token, userId, expiresAt: { gt: new Date() } },
    select: { snapshot: true },
  });
  const snapshot = saved?.snapshot as Snapshot | undefined;
  if (!snapshot || snapshot.organizationId !== organizationId)
    return { error: "This list expired. Go back and find pages again." };
  const { host, name, type, seed, sitemapUrls } = snapshot;
  const selected: Snapshot["pages"] = [];
  for (const index of new Set(indexes)) {
    const page = snapshot.pages[index];
    if (!page || new URL(page.url).host !== host) return { error: "Invalid page selection." };
    selected.push(page);
  }
  // Validate in small groups. A stale sitemap entry shouldn't create a
  // recurring job that can never succeed.
  const deadline = AbortSignal.timeout(25000);
  for (let i = 0; i < selected.length; i += 6) {
    const errors = await Promise.all(
      selected.slice(i, i + 6).map(async ({ url }) => {
        const page = new URL(url);
        const result = await requestSite(
          page,
          AbortSignal.any([deadline, AbortSignal.timeout(8000)]),
        );
        if ("error" in result) return `${page.pathname}: ${result.error}`;
      }),
    );
    const failure = errors.find(Boolean);
    if (failure) return { error: failure };
  }
  const schedule = monitoring?.schedule;
  const frequency = generateCron(
    schedule?.repeat ?? "weekly",
    monitoring?.time ?? "09:00",
    schedule?.repeat === "weekly" ? schedule.day : "0",
    schedule?.repeat === "monthly" ? schedule.day : undefined,
  );
  const nextScanAt = monitoring ? nextScanTime(frequency) : null;
  const result = await prisma.$transaction(async (tx) => {
    // Updating the project serializes competing submissions for the same site.
    const discoveredAt = new Date();
    const project = await tx.project.upsert({
      where: { organizationId_host: { organizationId, host } },
      create: {
        organizationId, userId, host, sitemapUrls, discoveredAt,
        alerts: { create: { emails: [workspace.user.email] } },
      },
      update: { discoveredAt, archivedAt: null },
    });
    if (!workspace.canUse(project.id)) return denied;
    if (sitemapUrls.length)
      await tx.project.update({
        where: { id: project.id },
        data: {
          sitemapUrls: [...new Set([...sitemapUrls, ...project.sitemapUrls])].slice(0, 32),
        },
      });
    const existing = await registered(project.id, selected.map((p) => p.url), tx);
    const data = selected
      .filter((p) => !existing.has(p.url))
      .map(({ url, sitemapUrl }) => ({
        projectId: project.id,
        userId,
        url,
        sitemapUrl,
        nextScanAt,
        metadata: {
          name: url === seed ? (name ?? "") : "",
          type: type ?? "",
          frequency,
        },
      }));
    if (!data.length)
      return { error: "These pages are already on this website. Go back to refresh the list." };
    const limit = await overLimit(tx, workspace, data.length, monitoring ? data.length : 0);
    if (limit) return { error: limit };
    const pages = await tx.route.createManyAndReturn({ data, select: scanPlanSelect });
    if (scan) await queueScans(tx, pages, { userId, trigger: "MANUAL" });
    await tx.pageDiscovery.deleteMany({ where: { id: token, userId } });
    await audit(workspace, "Added pages", `${pages.length} on ${host}`, project.id, tx);
    return { count: pages.length, id: pages[0]!.id, websiteId: project.id, host };
  });
  if ("error" in result) return result;
  refreshed();
  return result;
}

async function overLimit(
  tx: Prisma.TransactionClient,
  workspace: NonNullable<Awaited<ReturnType<typeof allowed>>>,
  pages: number,
  scheduled: number,
) {
  const { limits, organization } = workspace;
  const project = { organizationId: organization.id };
  if (limits.pages !== null) {
    const used = await tx.route.count({ where: { project, status: { not: "ARCHIVED" } } });
    if (used + pages > limits.pages)
      return `The ${limits.name} plan includes ${limits.pages} pages and ${used} are in use. Upgrade in Billing to add more.`;
  }
  if (scheduled && limits.scheduled !== null) {
    const used = await tx.route.count({ where: { project, nextScanAt: { not: null } } });
    if (used + scheduled > limits.scheduled)
      return `The ${limits.name} plan monitors ${limits.scheduled} ${limits.scheduled === 1 ? "page" : "pages"}. Turn off monitoring for these, or upgrade in Billing.`;
  }
  return null;
}
