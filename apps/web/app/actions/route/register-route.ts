"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { nextScanTime, prisma, type Prisma } from "@beacon/db";
import { requestSite } from "@/lib/check-page";
import { generateCron } from "@/lib/cron";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { findPages } from "@/lib/sitemap";
import {
  batchLimit,
  registerRouteSchema,
  scheduleSchema,
  type RegisterRouteFormValues,
} from "@/lib/zod-schemas";

type Discovery = Exclude<
  Awaited<ReturnType<typeof findPages>>,
  { error: string }
>;
type Snapshot = Discovery & Pick<RegisterRouteFormValues, "name" | "type">;

async function registered(
  userId: string,
  urls: string[],
  db: Prisma.TransactionClient = prisma,
) {
  const rows = await db.route.findMany({
    where: {
      userId,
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

export async function discoverPages(
  input: RegisterRouteFormValues,
  projectPageId?: string,
) {
  const user = await checkUnauthorizedAccess();
  const parsed = registerRouteSchema.safeParse(input);
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Enter a valid URL." };
  const { url, name, type } = parsed.data;
  const site = new URL(url);
  if (projectPageId !== undefined) {
    if (typeof projectPageId !== "string") return { error: "Invalid project." };
    const page = await prisma.route.findFirst({
      where: { id: projectPageId, userId: user.id },
      select: { url: true },
    });
    if (!page || new URL(page.url).origin !== site.origin)
      return { error: "Choose a path on this project’s site." };
  }
  const project = await prisma.project.findUnique({
    where: { userId_host: { userId: user.id, host: site.host } },
    select: { sitemapUrls: true },
  });
  const found = await findPages(site, project?.sitemapUrls ?? []);
  if ("error" in found) return found;
  const existing = await registered(
    user.id,
    found.pages.map((p) => p.url),
  );
  // The browser submits indexes into this account's discovery, never arbitrary
  // URLs, project IDs or sitemap provenance.
  const token = randomUUID();
  await prisma.pageDiscovery.create({
    data: {
      id: token,
      userId: user.id,
      snapshot: { ...found, name, type },
      expiresAt: new Date(Date.now() + 1800_000),
    },
  });
  return {
    token,
    host: found.host,
    partial: found.partial,
    sitemapUrls: found.sitemapUrls,
    pages: found.pages.map(({ url }, index) => ({
      index,
      url,
      existing: existing.has(url),
      entered: url === found.seed,
    })),
  };
}

export type PageChoices = Exclude<
  Awaited<ReturnType<typeof discoverPages>>,
  { error: string }
>;

const selection = z.object({
  token: z.uuid(),
  indexes: z.array(z.int().nonnegative()).min(1).max(batchLimit),
  scan: z.boolean(),
  monitoring: scheduleSchema.nullable(),
});

export async function registerPages(input: z.infer<typeof selection>) {
  const { id: userId } = await checkUnauthorizedAccess();
  const parsed = selection.safeParse(input);
  if (!parsed.success)
    return { error: "Check your page selection and scan time." };
  const { token, indexes, scan, monitoring } = parsed.data;
  const saved = await prisma.pageDiscovery.findUnique({
    where: { id: token, userId, expiresAt: { gt: new Date() } },
    select: { snapshot: true },
  });
  const snapshot = saved?.snapshot as Snapshot | undefined;
  if (!snapshot)
    return { error: "This list expired. Go back and find pages again." };
  const { host, name, type, seed, sitemapUrls } = snapshot;
  const selected: Snapshot["pages"] = [];
  for (const index of new Set(indexes)) {
    const page = snapshot.pages[index];
    if (!page || new URL(page.url).host !== host)
      return { error: "Invalid page selection." };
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
        if ("error" in result) return `${page.pathname} — ${result.error}`;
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
  const created = await prisma.$transaction(async (tx) => {
    // Updating the project serializes competing submissions for the same site.
    const key = { userId, host };
    const discoveredAt = new Date();
    const project = await tx.project.upsert({
      where: { userId_host: key },
      create: { ...key, sitemapUrls, discoveredAt },
      update: { discoveredAt },
    });
    if (sitemapUrls.length)
      await tx.project.update({
        where: { id: project.id, userId },
        data: {
          sitemapUrls: [
            ...new Set([...sitemapUrls, ...project.sitemapUrls]),
          ].slice(0, 32),
        },
      });
    const existing = await registered(
      userId,
      selected.map((p) => p.url),
      tx,
    );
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
    if (!data.length) return [];
    const pages = await tx.route.createManyAndReturn({
      data,
      select: { id: true },
    });
    if (scan)
      await tx.scanJob.createMany({
        data: pages.map(({ id }) => ({
          routeId: id,
          userId,
          dispatchPending: true,
        })),
      });
    await tx.pageDiscovery.deleteMany({ where: { id: token, userId } });
    return pages;
  });
  if (!created.length)
    return {
      error:
        "These pages are already in Projects. Go back to refresh the list.",
    };
  revalidatePath("/routes", "layout");
  return { count: created.length, id: created[0]!.id, host };
}
