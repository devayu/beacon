"use server";

import { redirect } from "next/navigation";
import { activeScanWhere, nextScanTime, prisma } from "@beacon/db";
import { deleteConfirmation } from "@/lib/delete-confirmation";
import { routeMetadata } from "@/lib/route-metadata";
import { allowed, audit, denied, refreshed, unavailable } from "@/lib/workspace";

export async function setScanPaused(id: string, paused: boolean) {
  const workspace = await allowed("scan");
  if (!workspace) return denied;
  if (typeof id !== "string" || typeof paused !== "boolean") return unavailable;
  const result = await prisma.scanJob.updateMany({
    where: {
      id,
      route: { project: workspace.projectWhere },
      ...activeScanWhere(),
      paused: !paused,
    },
    data: paused
      ? { paused: true, revision: { increment: 1 }, dispatchPending: false }
      : { paused: false, dispatchPending: true },
  });
  return result.count ? refreshed() : unavailable;
}

/** Stops a scan for good. A new revision makes the worker drop its result. */
export async function cancelScan(id: string) {
  const workspace = await allowed("scan");
  if (!workspace) return denied;
  if (typeof id !== "string") return unavailable;
  const result = await prisma.scanJob.updateMany({
    where: { id, route: { project: workspace.projectWhere }, ...activeScanWhere() },
    data: {
      status: "CANCELLED",
      paused: false,
      dispatchPending: false,
      completedAt: new Date(),
      revision: { increment: 1 },
    },
  });
  return result.count ? refreshed() : unavailable;
}

export async function setMonitoringPaused(id: string, paused: boolean) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  if (typeof id !== "string" || typeof paused !== "boolean") return unavailable;
  const changed = await prisma.$transaction(async (tx) => {
    const project = await tx.project.updateMany({
      where: { AND: [workspace.projectWhere, { id, monitoringPaused: !paused }] },
      data: { monitoringPaused: paused },
    });
    if (!project.count) return false;
    if (!paused) {
      // Skip the paused interval. Untouched pages with no schedule stay manual.
      const now = new Date();
      const overdue = await tx.route.findMany({
        where: { projectId: id, nextScanAt: { lte: now } },
        select: { id: true, nextScanAt: true, metadata: true },
      });
      for (const route of overdue) {
        const { frequency } = routeMetadata(route.metadata);
        if (!frequency) continue;
        await tx.route.updateMany({
          where: { id: route.id, nextScanAt: route.nextScanAt },
          data: { nextScanAt: nextScanTime(frequency, now) },
        });
      }
    }
    const { host } = await tx.project.findUniqueOrThrow({ where: { id }, select: { host: true } });
    await audit(workspace, paused ? "Paused monitoring" : "Resumed monitoring", host, id, tx);
    return true;
  });
  return changed ? refreshed() : unavailable;
}

/** Deletes one page, or a website with everything in it. */
export async function deletePages(
  target:
    | { kind: "website"; id: string }
    | { kind: "page"; id: string; fromReport: boolean },
  confirmation: string,
) {
  const website = target?.kind === "website";
  const workspace = await allowed(website ? "admin" : "edit");
  if (!workspace) return denied;
  if (!target || typeof target.id !== "string" || !["website", "page"].includes(target.kind))
    return unavailable;
  const { id, kind } = target;
  if (confirmation !== deleteConfirmation(kind))
    return { error: "Type the confirmation exactly as shown." };
  const deleted = await prisma.$transaction(async (tx) => {
    const project = await tx.project.findFirst({
      where: { AND: [workspace.projectWhere, website ? { id } : { routes: { some: { id } } }] },
      select: { id: true, host: true },
    });
    if (!project) return null;
    // Serialize with imports and manual starts. Lock the runs before reading
    // their capture URLs so a finishing scan cannot leave a file behind.
    await tx.$queryRaw`SELECT id FROM project WHERE id = ${project.id} FOR UPDATE`;
    const pages = await tx.$queryRaw<{ id: string; url: string }[]>`
      SELECT id, url FROM route WHERE "projectId" = ${project.id}
        AND (${website} OR id = ${id}) ORDER BY id FOR UPDATE`;
    if (!website && !pages.length) return null;
    const ids = pages.map((page) => page.id);
    const scans = await tx.$queryRaw<Record<string, string | null>[]>`
      SELECT "screenshotUrl", "thumbnailUrl", "violationsScreenshotUrl" FROM scan_job
      WHERE "routeId" = ANY(${ids}::text[]) FOR UPDATE`;
    const steps = website
      ? await tx.journeyCheckpoint.findMany({
          where: { run: { journey: { projectId: id } } },
          select: { screenshotUrl: true, thumbnailUrl: true },
        })
      : [];
    const urls = [...scans, ...steps]
      .flatMap((row) => Object.values(row))
      .filter((url): url is string => !!url);
    if (urls.length)
      await tx.pendingCaptureDeletion.createMany({
        data: urls.map((url) => ({ url })),
        skipDuplicates: true,
      });
    await tx.scanJob.deleteMany({ where: { routeId: { in: ids } } });
    await tx.route.deleteMany({ where: { id: { in: ids } } });
    if (website) await tx.project.delete({ where: { id } });
    await audit(
      workspace,
      website ? "Deleted website" : "Deleted page",
      website ? project.host : pages[0]!.url,
      website ? null : project.id,
      tx,
    );
    return project.id;
  });
  if (!deleted) return unavailable;
  const result = refreshed();
  if (website) redirect("/websites");
  if (target.kind === "page" && target.fromReport) redirect(`/websites/${deleted}/routes`);
  return result;
}
