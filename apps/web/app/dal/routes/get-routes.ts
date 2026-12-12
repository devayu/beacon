import "server-only";
import { cache } from "react";
import { prisma } from "@beacon/db";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { routeMetadata, routeName } from "@/lib/route-metadata";

export const getRegisteredRoutes = cache(async () => {
  const user = await checkUnauthorizedAccess();
  const routes = await prisma.route.findMany({
    where: { userId: user.id },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      url: true,
      metadata: true,
      ScanJob: {
        where: { status: "COMPLETED", userId: user.id },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          updatedAt: true,
          screenshotUrl: true,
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
    where: { userId: user.id, routeId: { in: routes.map((r) => r.id) } },
    orderBy: { createdAt: "desc" },
    distinct: ["routeId"],
    select: { routeId: true, status: true, createdAt: true },
  });
  const now = Date.now();
  return routes.map(({ id, url, metadata, ScanJob }) => {
    const { name, type } = routeMetadata(metadata);
    const scan = ScanJob[0];
    const last = latest.find((job) => job.routeId === id);
    // A job older than 15 minutes that never finished is treated as stale.
    const scanning =
      !!last &&
      !["COMPLETED", "FAILED"].includes(last.status) &&
      now - last.createdAt.getTime() < 15 * 60 * 1000;
    return {
      id,
      url,
      name: routeName(url, name),
      type,
      scannedAt: scan?.updatedAt,
      scanId: scan?.id,
      screenshotUrl: scan?.screenshotUrl ?? null,
      scanning,
      failed: last?.status === "FAILED",
      issues:
        scan?.violations.map(({ nodes, ...issue }) => ({
          ...issue,
          count: nodes.length,
        })) ?? [],
    };
  });
});

export type WorkspaceRoute = Awaited<
  ReturnType<typeof getRegisteredRoutes>
>[number];

export async function getRouteById(id: string) {
  const user = await checkUnauthorizedAccess();
  return prisma.route.findFirst({ where: { id, userId: user.id } });
}
