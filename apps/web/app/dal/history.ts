import "server-only";
import { z } from "zod";
import type { Impact } from "@beacon/core";
import { endedStatuses, prisma, type Prisma, type ScanStatus } from "@beacon/db";
import { captureSrc } from "@/lib/capture-src";
import { routeMetadata, routeName } from "@/lib/route-metadata";
import { pagePath } from "@/lib/url";
import { getWorkspace } from "@/lib/workspace";
import type { Counts } from "@/components/kit";

const pageSize = 40;
export type ScanQuery = { website?: string; page?: string; status?: string; trigger?: string; run?: string; p?: string };

const change = z.object({ previousId: z.string(), previousScore: z.number().nullable(), added: z.number(), resolved: z.number(), unchanged: z.number() });

export async function getScans(query: ScanQuery, websiteId?: string) {
  const { projectWhere } = await getWorkspace();
  const statuses: Record<string, ScanStatus[]> = {
    done: ["COMPLETED"], failed: ["FAILED", "BLOCKED"], cancelled: ["CANCELLED"],
  };
  const triggers = ["MANUAL", "SCHEDULE", "VERIFY", "API", "DEPLOY"] as const;
  const where: Prisma.ScanJobWhereInput = {
    route: { project: { AND: [projectWhere, { archivedAt: null }, websiteId || query.website ? { id: websiteId ?? query.website } : {}] } },
    ...(query.page ? { routeId: query.page } : {}),
    ...(query.run ? { runId: query.run } : {}),
    ...(query.status === "running"
      ? { status: { notIn: endedStatuses } }
      : query.status && Object.hasOwn(statuses, query.status) ? { status: { in: statuses[query.status] } } : {}),
    ...(triggers.find((trigger) => trigger === query.trigger) ? { trigger: query.trigger as (typeof triggers)[number] } : {}),
  };
  const page = Math.max(1, Math.min(100_000, Math.floor(Number(query.p)) || 1));
  const [rows, total] = await Promise.all([
    prisma.scanJob.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: {
        id: true, routeId: true, status: true, error: true, paused: true, createdAt: true, completedAt: true, viewport: true,
        trigger: true, score: true, comparison: true, environmentId: true, runId: true, main: true,
        route: { select: { url: true, metadata: true, project: { select: { id: true, name: true, host: true } } } },
        _count: { select: { violations: true } },
      },
    }),
    prisma.scanJob.count({ where }),
  ]);
  const names = new Map(
    (await prisma.environment.findMany({
      where: { id: { in: [...new Set(rows.flatMap((row) => row.environmentId ?? []))] } },
      select: { id: true, name: true },
    })).map(({ id, name }) => [id, name]),
  );
  return {
    page, total, pages: Math.max(1, Math.ceil(total / pageSize)),
    scans: rows.map(({ route, comparison, _count, environmentId, ...scan }) => ({
      ...scan,
      name: pagePath(routeName(route.url, routeMetadata(route.metadata).name), route.url),
      url: route.url,
      website: { id: route.project!.id, name: route.project!.name || route.project!.host },
      environment: environmentId ? names.get(environmentId) : undefined,
      findings: _count.violations,
      comparison: change.safeParse(comparison).data,
    })),
  };
}
export type ScanRow = Awaited<ReturnType<typeof getScans>>["scans"][number];

const runResult = z.object({
  score: z.number().nullable(),
  added: z.record(z.string(), z.number()),
  reasons: z.array(z.string()),
  pages: z.array(z.object({
    scan: z.string(), url: z.string(), viewport: z.string(), status: z.string(),
    score: z.number().nullable(), error: z.string().nullable().optional(),
  }).loose()),
});

export async function getCiRuns(websiteId: string, runId?: string) {
  const { projectWhere } = await getWorkspace();
  const runs = await prisma.scanRun.findMany({
    where: { projectId: websiteId, project: projectWhere, ...(runId ? { id: runId } : {}) },
    orderBy: { createdAt: "desc" },
    take: runId ? 1 : 20,
    include: { _count: { select: { scans: true } } },
  });
  return runs.map(({ result, ...run }) => ({ ...run, result: runResult.safeParse(result).data }));
}
export type CiRun = Awaited<ReturnType<typeof getCiRuns>>[number];

/** Two scans of one page, rule by rule and element by element. */
export async function getComparison(routeId: string, beforeId: string, afterId: string) {
  const { projectWhere } = await getWorkspace();
  const scans = await prisma.scanJob.findMany({
    where: { id: { in: [beforeId, afterId] }, routeId, status: "COMPLETED", route: { project: projectWhere } },
    select: {
      id: true, createdAt: true, score: true, viewport: true, variant: true, standard: true, environmentId: true,
      screenshotUrl: true, thumbnailUrl: true,
      violations: { select: { ruleId: true, impact: true, help: true, nodes: true } },
    },
  });
  const before = scans.find((scan) => scan.id === beforeId);
  const after = scans.find((scan) => scan.id === afterId);
  if (!before || !after || before.id === after.id) return null;
  const { elementSignatures } = await import("@beacon/core/build/vault");
  const rules = new Map<string, { rule: string; help: string; impact: Impact; before: string[]; after: string[] }>();
  for (const [side, scan] of [["before", before], ["after", after]] as const)
    for (const violation of scan.violations) {
      const row = rules.get(violation.ruleId) ?? { rule: violation.ruleId, help: violation.help, impact: violation.impact, before: [], after: [] };
      row[side] = elementSignatures(violation.ruleId, violation.nodes as { html?: string }[]);
      rules.set(violation.ruleId, row);
    }
  const rows = [...rules.values()].map(({ before: old, after: now, ...rule }) => {
    const unchanged = now.filter((key) => old.includes(key)).length;
    return { ...rule, added: now.length - unchanged, resolved: old.length - unchanged, unchanged };
  });
  const clean = ({ violations, ...scan }: typeof before) => ({
    ...scan,
    counts: violations.reduce<Counts>((counts, { impact }) => ({ ...counts, [impact]: (counts[impact] ?? 0) + 1 }), {}),
    src: captureSrc(scan, "thumbnailUrl") ?? captureSrc(scan, "screenshotUrl"),
  });
  return { before: clean(before), after: clean(after), rows, comparable: before.variant === after.variant };
}
