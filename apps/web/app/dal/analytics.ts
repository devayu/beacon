import "server-only";
import { categories, criteriaFromTags, criterion, impacts, openStatuses, siteScore, type Impact } from "@beacon/core";
import { healthTrend, prisma, scoresAt, type Prisma } from "@beacon/db";
import { getWorkspace } from "@/lib/workspace";

const day = 86_400_000;

export async function getAnalytics(websiteId: string | undefined, days: number) {
  const { projectWhere } = await getWorkspace();
  const project: Prisma.ProjectWhereInput = { AND: [projectWhere, { archivedAt: null }, websiteId ? { id: websiteId } : {}] };
  const now = new Date();
  const from = new Date(now.getTime() - days * day);
  const [trend, scores, before, issues, scans, assessed, journeys] = await Promise.all([
    healthTrend(project, from, now, days <= 30 ? 15 : 24),
    scoresAt(project, now),
    scoresAt(project, from),
    prisma.issue.findMany({
      where: { project },
      select: {
        ruleId: true, help: true, impact: true, category: true, tags: true, status: true, place: true, projectId: true,
        firstSeenAt: true, resolvedAt: true, reopenCount: true, count: true,
      },
    }),
    prisma.scanJob.groupBy({ by: ["status"], where: { route: { project }, createdAt: { gte: from } }, _count: true }),
    prisma.assessment.count({ where: { project, signedOffAt: { not: null } } }),
    prisma.journey.count({ where: { project } }),
  ]);
  const open = issues.filter((issue) => openStatuses.includes(issue.status));
  const closed = issues.filter((issue) => issue.status === "RESOLVED" && issue.resolvedAt);

  const steps = days <= 7 ? 7 : days <= 30 ? 10 : 12;
  const width = (days * day) / steps;
  const flow = Array.from({ length: steps }, (_, i) => {
    const start = from.getTime() + i * width;
    const inside = (date: Date | null) => !!date && date.getTime() >= start && date.getTime() < start + width;
    return {
      at: new Date(start).toISOString(),
      a: issues.filter((issue) => inside(issue.firstSeenAt)).length,
      b: closed.filter((issue) => inside(issue.resolvedAt)).length,
    };
  });

  const count = <K extends string>(keys: K[]) => {
    const total = new Map<K, number>();
    for (const key of keys) total.set(key, (total.get(key) ?? 0) + 1);
    return [...total].sort((a, b) => b[1] - a[1]);
  };
  const recent = closed.filter((issue) => issue.resolvedAt! >= from);
  const daysToFix = (list: typeof closed) =>
    list.length ? Math.round((list.reduce((sum, i) => sum + (i.resolvedAt!.getTime() - i.firstSeenAt.getTime()) / day, 0) / list.length) * 10) / 10 : null;
  const age = (issue: (typeof issues)[number]) => (now.getTime() - issue.firstSeenAt.getTime()) / day;
  const ages: [string, number, number][] = [["Under 7 days", 0, 7], ["7 to 30 days", 7, 30], ["30 to 90 days", 30, 90], ["Over 90 days", 90, Infinity]];
  const byRule = Map.groupBy(open, (issue) => issue.ruleId);
  const runs = Object.fromEntries(scans.map((scan) => [scan.status, scan._count]));
  const done = runs.COMPLETED ?? 0;
  const ended = done + (runs.FAILED ?? 0) + (runs.BLOCKED ?? 0);
  return {
    trend: trend.map(({ at, score }) => ({ at, value: score })),
    score: siteScore(scores), previous: siteScore(before),
    pages: { total: scores.length, scanned: scores.filter((page) => page.score !== null).length },
    flow, assessed, journeys,
    added: issues.filter((issue) => issue.firstSeenAt >= from).length,
    resolved: recent.length,
    open: open.length,
    severity: impacts.map((impact) => ({ impact, count: open.filter((issue) => issue.impact === impact).length })),
    categories: count(open.map((issue) => issue.category as keyof typeof categories)).map(([key, value]) => ({ key, name: categories[key] ?? key, value })),
    criteria: count(open.flatMap((issue) => criteriaFromTags(issue.tags))).slice(0, 10).map(([id, value]) => ({ id, name: criterion(id)?.name ?? id, level: criterion(id)?.level ?? "A", value })),
    fixTime: daysToFix(recent),
    fixTimeByImpact: impacts.map((impact) => ({ impact, days: daysToFix(recent.filter((issue) => issue.impact === impact)), count: recent.filter((issue) => issue.impact === impact).length })),
    ages: ages.map(([label, min, max]) => ({ label, value: open.filter((issue) => age(issue) >= min && age(issue) < max).length })),
    recurring: issues.filter((issue) => issue.reopenCount > 0).length,
    rules: [...byRule].map(([rule, list]) => ({
      rule, help: list[0]!.help, impact: list.map((i) => i.impact).sort((a, b) => impacts.indexOf(a) - impacts.indexOf(b))[0]! as Impact,
      places: new Set(list.map((issue) => issue.projectId + issue.place)).size,
    })).sort((a, b) => b.places - a.places || impacts.indexOf(a.impact) - impacts.indexOf(b.impact)).slice(0, 8),
    scans: { total: ended, successRate: ended ? Math.round((done / ended) * 100) : null },
  };
}
