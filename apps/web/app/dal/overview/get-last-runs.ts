import "server-only";
import { captureSrc } from "@/lib/capture-src";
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
      paused: true,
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

const analysisText = z.string().trim().optional().catch(undefined);
const factor = z
  .object({
    score: z.number().min(1).max(10),
    reasoning: analysisText,
  })
  .optional()
  .catch(undefined);
const analysis = z
  .object({
    ruleId: z.string(),
    recommendation: analysisText,
    plainRecommendation: analysisText,
    detailedExplanation: analysisText,
    explanation: analysisText,
    priority: z
      .enum(["URGENT", "HIGH", "MEDIUM", "LOW"])
      .optional()
      .catch(undefined),
    factors: z
      .object({
        impact: factor,
        reach: factor,
        frequency: factor,
        legalRisk: factor,
        reuseFactor: factor,
        reuseFactory: factor, // Older reports used this spelling.
        effort: factor,
      })
      .transform(({ reuseFactory, ...scores }) => ({
        ...scores,
        reuseFactor: scores.reuseFactor ?? reuseFactory,
      }))
      .optional()
      .catch(undefined),
  })
  .transform((result) => ({
    ...result,
    localEstimate: result.detailedExplanation?.endsWith(
      "Priority estimated locally.",
    ),
  }));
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
  return readRuns(user.id, routeId, runId);
}

/** The caller decides who is asking: an account, or a visitor's own scan. */
export async function readRuns(
  userId: string,
  routeId: string,
  runId?: string,
) {
  const where = { routeId, userId, status: "COMPLETED" as const };
  const runs = await prisma.scanJob.findMany({
    where,
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      createdAt: true,
      _count: { select: { violations: true } },
    },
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
  // A partial or older result shouldn't hide analysis for the other findings.
  const recommendations = new Map<string, z.infer<typeof analysis>>();
  if (Array.isArray(transformedResult)) {
    for (const entry of transformedResult) {
      const result = analysis.safeParse(entry);
      if (result.success) recommendations.set(result.data.ruleId, result.data);
    }
  }
  const issues = violations.map(({ nodes, ...issue }) => ({
    ...issue,
    count: nodes.length,
    analysis: recommendations.get(issue.ruleId),
    elements: nodes
      .map((node) => element.safeParse(node).data)
      .filter((node) => !!node),
  }));
  return {
    runs,
    report: {
      ...summary,
      screenshotUrl: captureSrc(scan, "screenshotUrl"),
      violationsScreenshotUrl: captureSrc(scan, "violationsScreenshotUrl"),
      issues,
    },
  };
}
export type ScanHistory = Awaited<ReturnType<typeof getLastRuns>>;
