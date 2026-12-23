import {
  categories, criteriaFor, criteriaFromTags, impacts, isStandard, manualChecks, openStatuses, scoreLabel, siteScore, standards,
  type Category, type Impact,
} from "@beacon/core";
import type { Prisma } from "../generated/prisma";
import { prisma } from "./client";

export const reportKinds = {
  executive: { name: "Executive summary", detail: "Health, trend and what to do next, on one page" },
  technical: { name: "Technical audit", detail: "Every open issue with its element, rule and fix" },
  progress: { name: "Remediation progress", detail: "What was found, fixed and reopened in the period" },
  regression: { name: "Regressions", detail: "Issues that appeared or came back in the period" },
  wcag: { name: "WCAG assessment", detail: "Automated results and manual checks for each criterion" },
  comparison: { name: "Website comparison", detail: "Every website side by side" },
} as const;
export type ReportKind = keyof typeof reportKinds;
export const isReportKind = (value: unknown): value is ReportKind =>
  typeof value === "string" && Object.hasOwn(reportKinds, value);

type Count = Record<Impact, number>;
export const emptyCount = (): Count => ({ CRITICAL: 0, SERIOUS: 0, MODERATE: 0, MINOR: 0 });

/** The latest scored scan of each page at a moment, for its main screen size. */
export async function scoresAt(projectWhere: Prisma.ProjectWhereInput, at = new Date()) {
  const routes = await prisma.route.findMany({
    where: { project: projectWhere, status: { not: "ARCHIVED" } },
    select: {
      id: true,
      projectId: true,
      highPriority: true,
      ScanJob: {
        where: { main: true, status: "COMPLETED", score: { not: null }, createdAt: { lte: at } },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { id: true, score: true, createdAt: true },
      },
    },
  });
  return routes.map((route) => ({
    routeId: route.id,
    projectId: route.projectId!,
    high: route.highPriority,
    score: route.ScanJob[0]?.score ?? null,
    scanId: route.ScanJob[0]?.id,
  }));
}

/** Site health at the end of each step. Days before the first scan are null. */
export async function healthTrend(projectWhere: Prisma.ProjectWhereInput, from: Date, to: Date, points = 12) {
  const [routes, scans] = await Promise.all([
    prisma.route.findMany({
      where: { project: projectWhere, status: { not: "ARCHIVED" } },
      select: { id: true, highPriority: true },
    }),
    prisma.scanJob.findMany({
      where: { route: { project: projectWhere }, main: true, status: "COMPLETED", score: { not: null }, createdAt: { lte: to } },
      orderBy: { createdAt: "asc" },
      select: { routeId: true, score: true, createdAt: true },
    }),
  ]);
  const latest = new Map<string, number>();
  const step = (to.getTime() - from.getTime()) / (points - 1);
  let next = 0;
  return Array.from({ length: points }, (_, i) => {
    const at = new Date(from.getTime() + step * i);
    for (; next < scans.length && scans[next]!.createdAt <= at; next++)
      latest.set(scans[next]!.routeId, scans[next]!.score!);
    return {
      at: at.toISOString(),
      score: siteScore(routes.map((r) => ({ score: latest.get(r.id) ?? null, high: r.highPriority }))),
    };
  });
}

export async function buildReport(input: {
  organizationId: string;
  projectId?: string | null;
  /** Limits members with access to some websites. */
  projectIds?: string[];
  kind: ReportKind;
  from: Date;
  to: Date;
}) {
  const { organizationId, projectId, projectIds, kind, from, to } = input;
  const where: Prisma.ProjectWhereInput = {
    organizationId,
    archivedAt: null,
    AND: [projectId ? { id: projectId } : {}, projectIds?.length ? { id: { in: projectIds } } : {}],
  };
  const [organization, projects, issues, scans, trend, scores, assessments] = await Promise.all([
    prisma.organization.findUniqueOrThrow({
      where: { id: organizationId },
      select: { name: true, brandName: true, brandColor: true, brandWebsite: true, brandLogoId: true },
    }),
    prisma.project.findMany({
      where,
      orderBy: { host: "asc" },
      select: { id: true, name: true, host: true, client: true, standard: true, targetScore: true, _count: { select: { routes: true } } },
    }),
    prisma.issue.findMany({
      where: { project: where, firstSeenAt: { lte: to } },
      orderBy: [{ impact: "desc" }, { count: "desc" }],
      select: {
        id: true, projectId: true, routeId: true, place: true, ruleId: true, impact: true, help: true, description: true, helpUrl: true,
        tags: true, category: true, selector: true, html: true, count: true, status: true, reason: true,
        firstSeenAt: true, resolvedAt: true, reopenedAt: true, variant: true,
      },
    }),
    prisma.scanJob.groupBy({
      by: ["status"],
      where: { route: { project: where }, createdAt: { gte: from, lte: to } },
      _count: true,
    }),
    healthTrend(where, from, to),
    scoresAt(where, to),
    kind === "wcag"
      ? prisma.assessment.findMany({
          where: { project: where, createdAt: { lte: to } },
          orderBy: { createdAt: "desc" },
          select: {
            id: true, projectId: true, title: true, standard: true, scope: true, setup: true, auditor: true, summary: true,
            signedOffBy: true, signedOffAt: true,
            results: { select: { key: true, result: true, notes: true, _count: { select: { attachments: true } } } },
          },
        })
      : [],
  ]);
  const open = issues.filter((issue) => openStatuses.includes(issue.status));
  const inRange = (date: Date | null) => !!date && date >= from && date <= to;
  const count = (list: typeof issues) => {
    const total = emptyCount();
    for (const issue of list) total[issue.impact]++;
    return total;
  };
  const row = (issue: (typeof issues)[number]) => ({
    id: issue.id,
    projectId: issue.projectId,
    place: issue.place,
    viewport: issue.variant.split("|")[0],
    rule: issue.ruleId,
    impact: issue.impact,
    title: issue.help,
    description: issue.description,
    helpUrl: issue.helpUrl,
    criteria: criteriaFromTags(issue.tags),
    category: issue.category as Category,
    selector: issue.selector,
    html: issue.html?.slice(0, 1200) ?? null,
    count: issue.count,
    status: issue.status,
    reason: issue.reason,
    firstSeen: issue.firstSeenAt.toISOString(),
    resolved: issue.resolvedAt?.toISOString() ?? null,
  });
  const added = issues.filter((issue) => inRange(issue.firstSeenAt));
  const resolved = issues.filter((issue) => issue.status === "RESOLVED" && inRange(issue.resolvedAt));
  const reopened = issues.filter((issue) => inRange(issue.reopenedAt));
  const fixDays = resolved.map((i) => (i.resolvedAt!.getTime() - i.firstSeenAt.getTime()) / 86_400_000);
  const score = siteScore(scores);
  const runs = Object.fromEntries(scans.map((s) => [s.status, s._count]));
  const done = runs.COMPLETED ?? 0;
  const ended = done + (runs.FAILED ?? 0) + (runs.BLOCKED ?? 0);

  // The same problem across pages is one thing to fix.
  const groups = new Map<string, { rule: string; title: string; impact: Impact; pages: Set<string>; count: number; helpUrl: string; category: string }>();
  for (const issue of open) {
    const group = groups.get(issue.ruleId) ?? {
      rule: issue.ruleId, title: issue.help, impact: issue.impact, pages: new Set<string>(), count: 0, helpUrl: issue.helpUrl, category: issue.category,
    };
    group.pages.add(issue.projectId + issue.place);
    group.count += issue.count;
    if (impacts.indexOf(issue.impact) < impacts.indexOf(group.impact)) group.impact = issue.impact;
    groups.set(issue.ruleId, group);
  }

  const standard = projects.length === 1 && isStandard(projects[0]!.standard) ? projects[0]!.standard : "wcag22-aa";
  const latestAssessment = assessments[0];
  const listed = kind === "regression" ? [...new Set([...added, ...reopened])] : kind === "progress" ? [...new Set([...resolved, ...reopened, ...added])] : open;
  return {
    version: 1,
    kind,
    from: from.toISOString(),
    to: to.toISOString(),
    createdAt: new Date().toISOString(),
    brand: {
      name: organization.brandName || organization.name,
      color: organization.brandColor,
      website: organization.brandWebsite,
      logoId: organization.brandLogoId,
      custom: !!organization.brandName,
    },
    standard: standards[standard].name,
    score,
    scoreLabel: score === null ? null : scoreLabel(score),
    trend,
    pages: { total: scores.length, scanned: scores.filter((s) => s.score !== null).length },
    scans: { total: ended, successRate: ended ? Math.round((done / ended) * 100) : null },
    open: count(open),
    added: added.length,
    resolved: resolved.length,
    reopened: reopened.length,
    averageDaysToFix: fixDays.length ? Math.round((fixDays.reduce((a, b) => a + b, 0) / fixDays.length) * 10) / 10 : null,
    dismissed: issues.filter((i) => i.status === "ACCEPTED_RISK" || i.status === "FALSE_POSITIVE").map(row),
    categories: Object.entries(categories).flatMap(([key, name]) => {
      const total = open.filter((issue) => issue.category === key).length;
      return total ? [{ key, name, count: total }] : [];
    }).sort((a, b) => b.count - a.count),
    priorities: [...groups.values()]
      .sort((a, b) => impacts.indexOf(a.impact) - impacts.indexOf(b.impact) || b.pages.size - a.pages.size || b.count - a.count)
      .slice(0, 10)
      .map((group) => ({ ...group, pages: group.pages.size })),
    websites: projects.map((project) => {
      const own = scores.filter((s) => s.projectId === project.id);
      return {
        id: project.id,
        name: project.name || project.host,
        host: project.host,
        client: project.client,
        target: project.targetScore,
        pages: own.length,
        score: siteScore(own),
        open: count(open.filter((issue) => issue.projectId === project.id)),
        resolved: resolved.filter((issue) => issue.projectId === project.id).length,
      };
    }),
    issues: kind === "executive" || kind === "comparison" ? [] : listed.slice(0, 2000).map(row),
    criteria:
      kind === "wcag"
        ? criteriaFor(standard).map((c) => {
            const failing = open.filter((issue) => criteriaFromTags(issue.tags).includes(c.id));
            const manual = latestAssessment?.results.find((r) => r.key === "wcag." + c.id);
            return { id: c.id, name: c.name, level: c.level, automated: failing.length, manual: manual?.result ?? null, notes: manual?.notes ?? "" };
          })
        : [],
    assessment: latestAssessment
      ? {
          title: latestAssessment.title, scope: latestAssessment.scope, setup: latestAssessment.setup, auditor: latestAssessment.auditor,
          summary: latestAssessment.summary, signedOffBy: latestAssessment.signedOffBy, signedOffAt: latestAssessment.signedOffAt?.toISOString() ?? null,
          checks: manualChecks(standard)
            .filter((check) => check.group !== "WCAG")
            .map((check) => {
              const result = latestAssessment.results.find((r) => r.key === check.key);
              return { group: check.group, title: check.title, result: result?.result ?? null, notes: result?.notes ?? "", files: result?._count.attachments ?? 0 };
            }),
        }
      : null,
  };
}
export type ReportData = Awaited<ReturnType<typeof buildReport>>;
