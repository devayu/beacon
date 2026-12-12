"use server";

import { activeScanWhere, nextScanTime, prisma } from "@beacon/db";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { deleteConfirmation } from "@/lib/delete-confirmation";
import { routeMetadata } from "@/lib/route-metadata";

const unavailable = { error: "This item changed. Refresh and try again." };

function refreshWorkspace() {
  revalidatePath("/", "layout");
  return { error: null };
}

export async function setScanPaused(id: string, paused: boolean) {
  const { id: userId } = await checkUnauthorizedAccess();
  if (typeof id !== "string" || typeof paused !== "boolean") return unavailable;
  const result = await prisma.scanJob.updateMany({
    where: {
      id,
      userId,
      route: { userId },
      ...activeScanWhere(),
      paused: !paused,
    },
    data: paused
      ? { paused: true, revision: { increment: 1 }, dispatchPending: false }
      : { paused: false, dispatchPending: true },
  });
  if (!result.count) return unavailable;
  return refreshWorkspace();
}

export async function setMonitoringPaused(id: string, paused: boolean) {
  const { id: userId } = await checkUnauthorizedAccess();
  if (typeof id !== "string" || typeof paused !== "boolean") return unavailable;
  const changed = await prisma.$transaction(async (tx) => {
    const project = await tx.project.updateMany({
      where: { id, userId, monitoringPaused: !paused },
      data: { monitoringPaused: paused },
    });
    if (!project.count) return false;
    if (!paused) {
      // Skip the paused interval. Untouched pages with no schedule stay manual.
      const now = new Date();
      const overdue = await tx.route.findMany({
        where: { projectId: id, userId, nextScanAt: { lte: now } },
        select: { id: true, nextScanAt: true, metadata: true },
      });
      for (const route of overdue) {
        const { frequency } = routeMetadata(route.metadata);
        if (!frequency) continue;
        await tx.route.updateMany({
          where: { id: route.id, userId, nextScanAt: route.nextScanAt },
          data: { nextScanAt: nextScanTime(frequency, now) },
        });
      }
    }
    return true;
  });
  return changed ? refreshWorkspace() : unavailable;
}

export async function deletePages(
  target:
    | { kind: "project"; id: string; count: number }
    | { kind: "page"; id: string; lastPage: boolean; fromReport: boolean },
  confirmation: string,
) {
  const { id: userId } = await checkUnauthorizedAccess();
  if (
    !target ||
    typeof target.id !== "string" ||
    !["project", "page"].includes(target.kind)
  )
    return unavailable;
  const { id, kind } = target;
  if (confirmation !== deleteConfirmation(kind)) {
    return { error: "Type the confirmation exactly as shown." };
  }
  const deleted = await prisma.$transaction(async (tx) => {
    const projectId =
      kind === "project"
        ? id
        : (
            await tx.route.findFirst({
              where: { id, userId },
              select: { projectId: true },
            })
          )?.projectId;
    // Serialize with imports and manual starts. Lock the runs before reading
    // their capture URLs so a finishing scan cannot leave a file behind.
    if (projectId)
      await tx.$queryRaw`SELECT id FROM project WHERE id = ${projectId} AND "userId" = ${userId} FOR UPDATE`;
    const pages = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM route WHERE "userId" = ${userId}
        AND (CASE WHEN ${kind === "project"} THEN "projectId" ELSE id END) = ${id}
      ORDER BY id FOR UPDATE`;
    if (!pages.length || (kind === "project" && target.count !== pages.length))
      return false;
    if (
      kind === "page" &&
      projectId &&
      !target.lastPage &&
      (await tx.route.count({ where: { userId, projectId } })) === 1
    )
      return false;
    const ids = pages.map((page) => page.id);
    const jobs = await tx.$queryRaw<
      {
        screenshotUrl: string | null;
        thumbnailUrl: string | null;
        violationsScreenshotUrl: string | null;
      }[]
    >`
      SELECT "screenshotUrl", "thumbnailUrl", "violationsScreenshotUrl" FROM scan_job
      WHERE "routeId" = ANY(${ids}::text[]) FOR UPDATE`;
    const urls = jobs
      .flatMap((job) => [job.screenshotUrl, job.thumbnailUrl, job.violationsScreenshotUrl])
      .filter((url): url is string => !!url);
    if (urls.length)
      await tx.pendingCaptureDeletion.createMany({
        data: urls.map((url) => ({ url })),
        skipDuplicates: true,
      });
    await tx.scanJob.deleteMany({ where: { routeId: { in: ids } } });
    await tx.route.deleteMany({ where: { userId, id: { in: ids } } });
    if (projectId)
      await tx.project.deleteMany({
        where: { id: projectId, userId, routes: { none: {} } },
      });
    return true;
  });
  if (!deleted) return unavailable;
  const result = refreshWorkspace();
  if (kind === "project" || target.fromReport || target.lastPage)
    redirect("/routes");
  return result;
}
