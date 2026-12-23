import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { openStatuses, siteScore, type Impact } from "@beacon/core";
import { prisma, type Prisma } from "@beacon/db";
import { getRegisteredRoutes, readRoutes } from "@/app/dal/routes/get-routes";
import { getWorkspace } from "@/lib/workspace";
import type { Counts } from "@/components/kit";

export async function openCounts(where: Prisma.IssueWhereInput) {
  const rows = await prisma.issue.groupBy({
    by: ["projectId", "impact"],
    where: { AND: [where, { status: { in: openStatuses } }] },
    _count: true,
  });
  const byWebsite = new Map<string, Counts>();
  const total: Counts = {};
  for (const { projectId, impact, _count } of rows) {
    const counts = byWebsite.get(projectId) ?? {};
    counts[impact] = _count;
    byWebsite.set(projectId, counts);
    total[impact] = (total[impact] ?? 0) + _count;
  }
  return { byWebsite, total };
}
export const sum = (counts: Partial<Record<Impact, number>>) =>
  Object.values(counts).reduce((a, b) => a + b, 0);

/** Every website with its health, newest activity and open issues. */
export const getWebsites = cache(async () => {
  const { projectWhere } = await getWorkspace();
  const [projects, routes, issues] = await Promise.all([
    prisma.project.findMany({
      where: projectWhere,
      orderBy: { host: "asc" },
      select: {
        id: true, name: true, host: true, client: true, archivedAt: true,
        monitoringPaused: true, targetScore: true, verifiedAt: true,
        _count: { select: { routes: true } },
      },
    }),
    getRegisteredRoutes(),
    openCounts({ project: projectWhere }),
  ]);
  const byProject = Map.groupBy(routes, (route) => route.projectId);
  return projects.map((project) => {
    const pages = byProject.get(project.id) ?? [];
    const scanned = pages.filter((page) => page.scannedAt);
    return {
      ...project,
      name: project.name || project.host,
      url: pages[0]?.url ?? "https://" + project.host,
      favicon: pages.find((page) => page.favicon)?.favicon,
      pages: project.archivedAt ? project._count.routes : pages.length,
      scanned: scanned.length,
      scanning: pages.some((page) => page.scanning),
      failed: pages.filter((page) => page.failed).length,
      monitored: pages.filter((page) => page.nextScanAt).length,
      score: siteScore(pages.map((page) => ({ score: page.score, high: page.highPriority }))),
      scannedAt: scanned
        .map((page) => page.scannedAt!)
        .sort((a, b) => b.getTime() - a.getTime())[0],
      issues: issues.byWebsite.get(project.id) ?? {},
    };
  });
});
export type Website = Awaited<ReturnType<typeof getWebsites>>[number];

/** One website, or a 404 when it isn't in this workspace. */
export const getWebsite = cache(async (id: string) => {
  const { projectWhere } = await getWorkspace();
  const project = await prisma.project.findFirst({ where: { AND: [projectWhere, { id }] } });
  if (!project) notFound();
  const all = await readRoutes({ projectId: id });
  const pages = all.filter((page) => page.status !== "ARCHIVED");
  return {
    ...project,
    title: project.name || project.host,
    pages,
    archivedPages: all.filter((page) => page.status === "ARCHIVED"),
    url: pages[0]?.url ?? "https://" + project.host,
  };
});

export const getMembers = cache(async () => {
  const { organization } = await getWorkspace();
  const members = await prisma.member.findMany({
    where: { organizationId: organization.id },
    orderBy: { createdAt: "asc" },
    select: {
      id: true, role: true, projectIds: true, createdAt: true,
      user: { select: { id: true, name: true, email: true } },
    },
  });
  return members;
});
