import "server-only";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { prisma } from "@beacon/db";
import { routeMetadata, routeName } from "@/lib/route-metadata";
import { z } from "zod";

export async function getHistory(page = 1, limit = 20) {
  const user = await checkUnauthorizedAccess();
  const scans = await prisma.scanJob.findMany({
    where: { userId: user.id, route: { userId: user.id } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * limit,
    take: limit + 1,
    select: {
      id: true,
      createdAt: true,
      status: true,
      route: { select: { id: true, url: true, metadata: true } },
      _count: { select: { violations: true } },
    },
  });
  return {
    hasMore: scans.length > limit,
    scans: scans.slice(0, limit).map(({ route, _count, ...run }) => ({
      ...run,
      routeId: route.id,
      name: routeName(route.url, routeMetadata(route.metadata).name),
      count: _count.violations,
    })),
  };
}

const analysis = z.array(
  z.object({
    ruleId: z.string(),
    recommendation: z.string(),
    detailedExplanation: z.string(),
    explanation: z.string(),
  })
);
const element = z.object({
  html: z.string(),
  target: z.array(z.unknown()).optional(),
  failureSummary: z.string().optional(),
  box: z
    .object({
      x: z.number(),
      y: z.number(),
      w: z.number(),
      h: z.number(),
      pw: z.number(),
      ph: z.number(),
    })
    .optional(),
});

export async function getLastRuns(routeId: string, runId?: string) {
  const user = await checkUnauthorizedAccess();
  const where = { routeId, userId: user.id, status: "COMPLETED" as const };
  const runs = await prisma.scanJob.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: { id: true, createdAt: true, _count: { select: { violations: true } } },
  });
  const selected = runs.find((run) => run.id === runId) ?? runs[0];
  if (!selected) return { runs, report: null };
  const scan = await prisma.scanJob.findFirstOrThrow({
    where: { ...where, id: selected.id },
    select: {
      id: true,
      createdAt: true,
      screenshotUrl: true,
      violationsScreenshotUrl: true,
      transformedResult: true,
      violations: {
        orderBy: [{ priorityScore: "desc" }, { ruleId: "asc" }],
        select: {
          id: true,
          ruleId: true,
          impact: true,
          priorityScore: true,
          description: true,
          help: true,
          helpUrl: true,
          nodes: true,
        },
      },
    },
  });
  const { transformedResult, violations, ...summary } = scan;
  const recommendations = analysis.safeParse(transformedResult).data;
  const issues = violations.map(({ nodes, ...issue }) => ({
    ...issue,
    count: nodes.length,
    analysis: recommendations?.find((item) => item.ruleId === issue.ruleId),
    elements: nodes
      .map((node) => element.safeParse(node).data)
      .filter((node) => !!node),
  }));
  return { runs, report: { ...summary, issues } };
}
export type ScanHistory = Awaited<ReturnType<typeof getLastRuns>>;
