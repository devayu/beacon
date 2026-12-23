import "server-only";
import { captureSrc } from "@/lib/capture-src";
import { cache } from "react";
import { z } from "zod";
import { prisma } from "@beacon/db";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { routeMetadata, routeName } from "@/lib/route-metadata";

const scanIcon = z.object({
  testEnvironment: z.object({ favicon: z.string().max(2048).url() }),
});

export const getRegisteredRoutes = cache(async () => {
  const user = await checkUnauthorizedAccess();
  return readRoutes(user.id);
});

/** The caller decides who is asking: an account, or a visitor's own scan. */
export async function readRoutes(userId: string) {
  const routes = await prisma.route.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      url: true,
      metadata: true,
      nextScanAt: true,
      project: {
        select: {
          id: true,
          host: true,
          monitoringPaused: true,
          _count: { select: { routes: true } },
        },
      },
      ScanJob: {
        where: { status: "COMPLETED", userId },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          updatedAt: true,
          screenshotUrl: true,
          thumbnailUrl: true,
          result: true,
          violations: {
            select: {
              id: true,
              impact: true,
              ruleId: true,
              help: true,
              nodes: true,
            },
          },
        },
      },
    },
  });
  const latest = await prisma.scanJob.findMany({
    where: { userId, routeId: { in: routes.map((r) => r.id) } },
    orderBy: { createdAt: "desc" },
    distinct: ["routeId"],
    select: {
      id: true,
      routeId: true,
      status: true,
      updatedAt: true,
      paused: true,
      revision: true,
    },
  });
  const now = Date.now();
  const lastByRoute = new Map(latest.map((job) => [job.routeId, job]));
  return routes.map(({ id, url, metadata, nextScanAt, project, ScanJob }) => {
    const { name, type, frequency } = routeMetadata(metadata);
    const scan = ScanJob[0];
    const last = lastByRoute.get(id);
    const favicon = scanIcon.safeParse(scan?.result).data?.testEnvironment
      .favicon;
    const active =
      !!last &&
      !["COMPLETED", "FAILED"].includes(last.status) &&
      (last.paused || now - last.updatedAt.getTime() < 15 * 60 * 1000);
    return {
      id,
      url,
      name: routeName(url, name),
      projectId: project?.id,
      lastPage: project?._count.routes === 1,
      monitoringPaused: !!project?.monitoringPaused,
      projectHost: project?.host,
      favicon: favicon?.startsWith(new URL(url).origin + "/")
        ? favicon
        : undefined,
      nextScanAt,
      customName: name,
      type,
      frequency,
      scannedAt: scan?.updatedAt,
      scanId: scan?.id,
      screenshotUrl: captureSrc(scan, "screenshotUrl"),
      thumbnailUrl: captureSrc(scan, "thumbnailUrl"),
      activeScanId: active ? last.id : undefined,
      scanPaused: !!last?.paused,
      scanRevision: last?.revision ?? 0,
      scanning: active && !last.paused,
      failed: last?.status === "FAILED",
      issues:
        scan?.violations.map(({ nodes, ...issue }) => ({
          ...issue,
          count: nodes.length,
        })) ?? [],
    };
  });
}

export type WorkspaceRoute = Awaited<
  ReturnType<typeof getRegisteredRoutes>
>[number];

export async function getRouteById(id: string) {
  const user = await checkUnauthorizedAccess();
  return prisma.route.findFirst({ where: { id, userId: user.id } });
}
