import "server-only";
import { z } from "zod";
import { prisma, type Prisma } from "@beacon/db";
import { criteriaFromTags, isSpokenKind, type SpokenFinding } from "@beacon/core";
import { captureSrc } from "@/lib/capture-src";
import { humanVoice, voiceSelect } from "@/lib/voice";
import { getWorkspace } from "@/lib/workspace";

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
  // Where in the page it was, and what had to be opened to see it.
  state: z.string().optional(),
  colorScheme: z.enum(["light", "dark"]).optional().catch(undefined),
  checkData: z.record(z.string(), z.unknown()).optional().catch(undefined),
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

const reviewRule = z.object({
  id: z.string(),
  help: z.string(),
  description: z.string(),
  helpUrl: z.string(),
  count: z.number(),
  nodes: z.array(element),
});
const scanDetails = z.object({
  tagsByRule: z.record(z.string(), z.array(z.string())).optional(),
  statesTested: z.array(z.string()).optional().catch(undefined),
  review: z.array(reviewRule).optional().catch(undefined),
});
export type ReviewRule = z.infer<typeof reviewRule>;

const spokenBox = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const spokenPage = z.object({
  reader: z.string(),
  phrases: z.array(z.string()),
  cutShort: z.boolean(),
  controls: z.array(z.object({ name: z.string(), heard: z.array(z.string()) })),
  stops: z.array(z.object({ from: z.number(), box: spokenBox.optional(), also: z.array(spokenBox).optional() })),
  size: z.object({ w: z.number().positive(), h: z.number().positive() }),
  lang: z.string().optional(),
  controlCount: z.number(),
  pressed: z.boolean(),
  // A kind this version doesn't know is left out, not an error.
  findings: z
    .array(z.object({ kind: z.string(), seen: z.string(), heard: z.array(z.string()), pressed: z.string().optional(), stop: z.number().optional() }))
    .transform((all) => all.filter((finding): finding is SpokenFinding => isSpokenKind(finding.kind))),
});
export type Reading =
  | { state: "waiting" }
  | { state: "failed"; error: string }
  | { state: "done"; page: z.infer<typeof spokenPage> };

export function toReading(check: { status: string; result: unknown; error: string | null } | null): Reading | null {
  if (!check) return null;
  if (check.status === "PENDING" || check.status === "SCANNING") return { state: "waiting" };
  const page = spokenPage.safeParse(check.result).data;
  if (check.status === "COMPLETED" && page) return { state: "done", page };
  return { state: "failed", error: check.error || "The page couldn’t be read." };
}

const comparison = z.object({
  previousId: z.string(),
  previousScore: z.number().nullable(),
  added: z.number(),
  resolved: z.number(),
  unchanged: z.number(),
});

export async function getLastRuns(routeId: string, runId?: string) {
  const { projectWhere } = await getWorkspace();
  return readRuns({ route: { project: projectWhere } }, routeId, runId);
}

/** The caller decides who is asking: a workspace, or a visitor's own scan. */
export async function readRuns(
  access: Prisma.ScanJobWhereInput,
  routeId: string,
  runId?: string,
) {
  const where = { ...access, routeId, status: "COMPLETED" as const };
  const all = await prisma.scanJob.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      id: true,
      createdAt: true,
      viewport: true,
      environmentId: true,
      main: true,
      score: true,
      _count: { select: { violations: true } },
    },
  });
  const environments = new Map(
    (
      await prisma.environment.findMany({
        where: { id: { in: [...new Set(all.flatMap((run) => run.environmentId ?? []))] } },
        select: { id: true, name: true },
      })
    ).map(({ id, name }) => [id, name]),
  );
  const runs = all.map(({ environmentId, ...run }) => ({
    ...run,
    environmentId,
    environment: environmentId ? environments.get(environmentId) : undefined,
  }));
  const selected = runs.find((run) => run.id === runId) ?? runs.find((run) => run.main) ?? runs[0];
  if (!selected) return { runs, report: null };
  const scan = await prisma.scanJob.findFirstOrThrow({
    where: { ...where, id: selected.id },
    select: {
      id: true,
      createdAt: true,
      viewport: true,
      standard: true,
      engineVersion: true,
      ...voiceSelect,
      runId: true,
      score: true,
      comparison: true,
      result: true,
      screenshotUrl: true,
      violationsScreenshotUrl: true,
      transformedResult: true,
      spoken: { select: { status: true, result: true, error: true } },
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
          tags: true,
          issue: { select: { id: true, status: true, assigneeId: true } },
        },
      },
    },
  });
  const { transformedResult, violations, result, spoken, comparison: change, run, ...summary } = scan;
  const details = scanDetails.safeParse(result).data;
  // A partial or older result shouldn't hide analysis for the other findings.
  const recommendations = new Map<string, z.infer<typeof analysis>>();
  if (Array.isArray(transformedResult)) {
    for (const entry of transformedResult) {
      const parsed = analysis.safeParse(entry);
      if (parsed.success) recommendations.set(parsed.data.ruleId, parsed.data);
    }
  }
  const issues = violations.map(({ nodes, tags, ...issue }) => ({
    ...issue,
    criteria: criteriaFromTags(tags.length ? tags : details?.tagsByRule?.[issue.ruleId]),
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
      environment: selected.environment,
      comparison: comparison.safeParse(change).data,
      states: details?.statesTested ?? [],
      review: details?.review ?? [],
      reading: toReading(spoken),
      humanVoice: humanVoice({ ...summary, run }),
      screenshotUrl: captureSrc(scan, "screenshotUrl"),
      violationsScreenshotUrl: captureSrc(scan, "violationsScreenshotUrl"),
      issues,
    },
  };
}
export type ScanHistory = Awaited<ReturnType<typeof getLastRuns>>;
