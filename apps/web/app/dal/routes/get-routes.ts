import "server-only";
import { cache } from "react";
import { z } from "zod";
import { activeScanWhere, Prisma, prisma, type ViolationImpact } from "@beacon/db";
import { captureSrc } from "@/lib/capture-src";
import { routeMetadata, routeName } from "@/lib/route-metadata";
import { getWorkspace } from "@/lib/workspace";

export const getRegisteredRoutes = cache(async () => {
  const { projectWhere } = await getWorkspace();
  return readRoutes({
    status: { not: "ARCHIVED" },
    project: { AND: [projectWhere, { archivedAt: null }] },
  });
});

/** Any page the person may open, archived ones included. */
export const getRoute = cache(async (id: string) => {
  const { projectWhere } = await getWorkspace();
  const [route] = await readRoutes({ id, project: projectWhere });
  return route;
});

type Finding = {
  id: string;
  scanJobId: string;
  impact: ViolationImpact;
  ruleId: string;
  help: string;
  count: number;
};

/** The caller decides who is asking: a workspace, or a visitor's own scan. */
export async function readRoutes(where: Prisma.RouteWhereInput) {
  const routes = await prisma.route.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      url: true,
      metadata: true,
      nextScanAt: true,
      group: true,
      highPriority: true,
      status: true,
      pattern: true,
      viewports: true,
      profileId: true,
      baselineScanId: true,
      project: {
        select: {
          id: true,
          host: true,
          name: true,
          monitoringPaused: true,
          _count: { select: { routes: true } },
        },
      },
      ScanJob: {
        where: { status: "COMPLETED", main: true },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          createdAt: true,
          completedAt: true,
          updatedAt: true,
          screenshotUrl: true,
          thumbnailUrl: true,
          score: true,
        },
      },
    },
  });
  const ids = routes.map((route) => route.id);
  const scanIds = routes.flatMap(({ ScanJob }) => (ScanJob[0] ? [ScanJob[0].id] : []));
  // Reports hold every element's markup. Count it in the database instead of
  // sending all of it here.
  const [latest, active, findings, icons] = await Promise.all([
    prisma.scanJob.findMany({
      where: { routeId: { in: ids } },
      orderBy: { createdAt: "desc" },
      distinct: ["routeId"],
      select: { routeId: true, status: true, error: true, revision: true },
    }),
    prisma.scanJob.findMany({
      where: { routeId: { in: ids }, ...activeScanWhere() },
      orderBy: { createdAt: "desc" },
      select: { id: true, routeId: true, paused: true, revision: true },
    }),
    scanIds.length
      ? prisma.$queryRaw<Finding[]>`
          SELECT id, "scanJobId", impact, "ruleId", help, cardinality(nodes) AS count
          FROM accessibility_violation WHERE "scanJobId" = ANY(${scanIds}::text[])`
      : [],
    scanIds.length
      ? prisma.$queryRaw<{ id: string; favicon: string | null }[]>`
          SELECT id, result #>> '{testEnvironment,favicon}' AS favicon
          FROM scan_job WHERE id = ANY(${scanIds}::text[])`
      : [],
  ]);
  const lastByRoute = new Map(latest.map((job) => [job.routeId, job]));
  const activeByRoute = new Map(active.map((job) => [job.routeId, job]));
  const findingsByScan = Map.groupBy(findings, (finding) => finding.scanJobId);
  const iconByScan = new Map(icons.map(({ id, favicon }) => [id, favicon]));
  return routes.map(({ id, url, metadata, project, ScanJob, ...page }) => {
    const { name, type, frequency } = routeMetadata(metadata);
    const scan = ScanJob[0];
    const last = lastByRoute.get(id);
    const running = activeByRoute.get(id);
    const favicon = z.url().max(2048).safeParse(scan && iconByScan.get(scan.id)).data;
    return {
      ...page,
      id,
      url,
      name: routeName(url, name),
      projectId: project?.id,
      projectName: project?.name || project?.host,
      projectPages: project?._count.routes ?? 1,
      monitoringPaused: !!project?.monitoringPaused,
      projectHost: project?.host,
      favicon: favicon?.startsWith(new URL(url).origin + "/") ? favicon : undefined,
      customName: name,
      type,
      frequency,
      scannedAt: scan?.completedAt ?? scan?.updatedAt,
      scanId: scan?.id,
      score: scan?.score ?? null,
      screenshotUrl: captureSrc(scan, "screenshotUrl"),
      thumbnailUrl: captureSrc(scan, "thumbnailUrl"),
      activeScanId: running?.id,
      scanPaused: !!running?.paused,
      scanRevision: running?.revision ?? last?.revision ?? 0,
      scanning: !!running && !running.paused,
      failed: !running && (last?.status === "FAILED" || last?.status === "BLOCKED"),
      error: !running && last?.status !== "COMPLETED" ? last?.error : undefined,
      issues: (scan && findingsByScan.get(scan.id)) ?? [],
    };
  });
}

export type WorkspaceRoute = Awaited<ReturnType<typeof readRoutes>>[number];
