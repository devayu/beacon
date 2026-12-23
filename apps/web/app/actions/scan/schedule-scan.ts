"use server";

import { activeScanWhere, prisma, queueScans, scanPlanSelect, type ScanTrigger } from "@beacon/db";
import type { ServerActionResponse } from "@/lib/error";
import { allowed, audit, denied, findWebsite, unavailable, type Workspace } from "@/lib/workspace";
import { revalidatePath } from "next/cache";

const idle = { ScanJob: { none: activeScanWhere() } };

async function start(
  workspace: Workspace,
  ids: string[],
  trigger: ScanTrigger,
  environmentId?: string,
) {
  return prisma.$transaction(async (tx) => {
    // Two clicks at once must not start the same page twice.
    await tx.$queryRaw`SELECT id FROM route WHERE id = ANY(${ids}::text[]) ORDER BY id FOR UPDATE`;
    const routes = await tx.route.findMany({
      where: { id: { in: ids }, project: workspace.projectWhere, ...idle },
      select: scanPlanSelect,
    });
    return routes.length
      ? queueScans(tx, routes, { userId: workspace.user.id, trigger, environmentId })
      : [];
  });
}

/** Scans one page, at every screen size it's set up for. */
export async function scheduleScan(
  id: string,
  verify = false,
): Promise<ServerActionResponse<{ jobDbId: string; statusId: string }>> {
  const workspace = await allowed("scan");
  if (!workspace) return denied;
  if (typeof id !== "string") return { error: "Invalid page" };
  const [scan] = await start(workspace, [id], verify ? "VERIFY" : "MANUAL");
  if (!scan) return { error: "Page unavailable or a scan is already in progress." };
  // The Railway monitor dispatches all runs from the same durable outbox.
  return { jobDbId: scan.id, statusId: scan.id };
}

/** Scans the chosen pages of a website, or every active one. */
export async function scanWebsite(
  projectId: string,
  ids?: string[],
  environmentId?: string,
): Promise<{ error: string } | { error: null; pages: number; scans: number }> {
  const workspace = await allowed("scan");
  if (!workspace) return denied;
  const project = await findWebsite(workspace, projectId);
  if (!project || project.archivedAt) return unavailable;
  if (
    environmentId &&
    !(await prisma.environment.findFirst({ where: { id: environmentId, projectId }, select: { id: true } }))
  )
    return unavailable;
  const pages = await prisma.route.findMany({
    where: {
      projectId,
      ...(Array.isArray(ids) ? { id: { in: ids.filter((id) => typeof id === "string") } } : { status: "ACTIVE" }),
    },
    select: { id: true },
  });
  if (!pages.length) return { error: "Add a page first." };
  const scans = await start(workspace, pages.map((page) => page.id), "MANUAL", environmentId);
  if (!scans.length) return { error: "These pages are already being scanned." };
  const count = new Set(scans.map((scan) => scan.routeId)).size;
  await audit(workspace, "Started scans", `${count} ${count === 1 ? "page" : "pages"} on ${project.host}`, projectId);
  revalidatePath("/", "layout");
  return { error: null, pages: count, scans: scans.length };
}
