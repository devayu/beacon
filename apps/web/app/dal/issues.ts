import "server-only";
import { notFound } from "next/navigation";
import {
  categories, impacts, isViewport, issueStatuses, openStatuses,
  type Category, type Impact, type IssueStatus,
} from "@beacon/core";
import { prisma, type Prisma } from "@beacon/db";
import { getWorkspace } from "@/lib/workspace";

export type IssueQuery = Partial<
  Record<
    | "q" | "impact" | "status" | "website" | "assignee" | "category" | "rule" | "page" | "journey"
    | "viewport" | "label" | "criterion" | "since" | "sort" | "view" | "p",
    string
  >
>;
const pageSize = 50;
const priorities = ["URGENT", "HIGH", "MEDIUM", "LOW"];

/** "open" is the default. Anything unknown in the address is ignored. */
export function issueWhere(query: IssueQuery, userId: string): Prisma.IssueWhereInput {
  const list = <T extends string>(value: string | undefined, known: readonly T[]) =>
    (value?.split(",") ?? []).filter((item): item is T => (known as readonly string[]).includes(item));
  const shownImpacts = list<Impact>(query.impact, impacts);
  const status = query.status ?? "open";
  const statuses = list<IssueStatus>(status, issueStatuses);
  const since = query.since && !Number.isNaN(Date.parse(query.since)) ? new Date(query.since) : null;
  const and: Prisma.IssueWhereInput[] = [];
  if (status === "open") and.push({ status: { in: openStatuses } });
  else if (statuses.length) and.push({ status: { in: statuses } });
  if (shownImpacts.length) and.push({ impact: { in: shownImpacts } });
  if (query.website) and.push({ projectId: query.website });
  if (query.page) and.push({ routeId: query.page });
  if (query.journey) and.push({ journeyId: query.journey });
  if (query.rule) and.push({ ruleId: query.rule });
  if (query.category && Object.hasOwn(categories, query.category))
    and.push({ category: query.category as Category });
  if (query.viewport && isViewport(query.viewport)) and.push({ variant: { startsWith: query.viewport + "|" } });
  if (query.label) and.push({ labels: { has: query.label } });
  if (query.criterion && /^\d\.\d\.\d+$/.test(query.criterion))
    and.push({ tags: { has: "wcag" + query.criterion.replaceAll(".", "") } });
  if (since) and.push({ firstSeenAt: { gte: since } });
  if (query.assignee === "none") and.push({ assigneeId: null });
  else if (query.assignee) and.push({ assigneeId: query.assignee === "me" ? userId : query.assignee });
  const text = query.q?.trim();
  if (text)
    and.push({
      OR: (["help", "ruleId", "place", "selector"] as const).map((field) => ({
        [field]: { contains: text, mode: "insensitive" as const },
      })),
    });
  return { AND: and };
}

const rowSelect = {
  id: true, help: true, ruleId: true, impact: true, status: true, priority: true, place: true,
  variant: true, count: true, assigneeId: true, dueAt: true, labels: true, firstSeenAt: true,
  lastSeenAt: true, routeId: true, reopenCount: true,
  project: { select: { id: true, name: true, host: true } },
} satisfies Prisma.IssueSelect;
export type IssueRow = Prisma.IssueGetPayload<{ select: typeof rowSelect }> & { environment: string | null };

export async function getIssues(query: IssueQuery, websiteId?: string) {
  const { projectWhere, user } = await getWorkspace();
  const scope: Prisma.IssueWhereInput = {
    project: { AND: [projectWhere, { archivedAt: null }, websiteId ? { id: websiteId } : {}] },
  };
  const where: Prisma.IssueWhereInput = { AND: [scope, issueWhere(query, user.id)] };
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(query.p)) || 1));
  const orderBy: Prisma.IssueOrderByWithRelationInput[] =
    query.sort === "newest" ? [{ firstSeenAt: "desc" }]
      : query.sort === "oldest" ? [{ firstSeenAt: "asc" }]
        : query.sort === "due" ? [{ dueAt: { sort: "asc", nulls: "last" } }, { impact: "desc" }]
          : query.sort === "priority" ? [{ priority: "desc" }, { impact: "desc" }]
            : [{ impact: "desc" }, { count: "desc" }];
  const [rows, total, everything, byImpact, labels] = await Promise.all([
    prisma.issue.findMany({
      where, orderBy: [...orderBy, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize, select: rowSelect,
    }),
    prisma.issue.count({ where }),
    prisma.issue.count({ where: scope }),
    prisma.issue.groupBy({
      by: ["impact"],
      where: { AND: [scope, issueWhere({ ...query, impact: undefined }, user.id)] },
      _count: true,
    }),
    prisma.$queryRaw<{ label: string }[]>`
      SELECT DISTINCT unnest(i.labels) AS label FROM issue i JOIN project p ON p.id = i."projectId"
      WHERE p."organizationId" = ${projectWhere.organizationId} ORDER BY 1 LIMIT 100`,
  ]);
  // Rows name where a problem was seen unless that is the live site.
  const environments = new Map(
    (await prisma.environment.findMany({
      where: { id: { in: [...new Set(rows.map((row) => row.variant.split("|")[1]!).filter(Boolean))] }, project: projectWhere },
      select: { id: true, name: true },
    })).map(({ id, name }) => [id, name]),
  );
  return {
    rows: rows.map((row) => ({ ...row, environment: environments.get(row.variant.split("|")[1]!) ?? null })),
    total, everything, page, pages: Math.max(1, Math.ceil(total / pageSize)),
    impacts: Object.fromEntries(byImpact.map((row) => [row.impact, row._count])) as Partial<Record<Impact, number>>,
    labels: labels.map(({ label }) => label),
  };
}

/** The same rule across pages is usually one component to fix. */
export async function getIssueGroups(query: IssueQuery, websiteId?: string) {
  const { projectWhere, user } = await getWorkspace();
  const issues = await prisma.issue.findMany({
    where: {
      AND: [
        { project: { AND: [projectWhere, { archivedAt: null }, websiteId ? { id: websiteId } : {}] } },
        issueWhere(query, user.id),
      ],
    },
    select: { ruleId: true, help: true, impact: true, count: true, place: true, projectId: true, status: true, category: true },
  });
  return [...Map.groupBy(issues, (issue) => issue.ruleId)]
    .map(([rule, list]) => ({
      rule,
      help: list[0]!.help,
      impact: list.map((issue) => issue.impact).sort((a, b) => impacts.indexOf(a) - impacts.indexOf(b))[0]!,
      category: list[0]!.category as Category,
      issues: list.length,
      places: new Set(list.map((issue) => issue.projectId + issue.place)).size,
      elements: list.reduce((total, issue) => total + issue.count, 0),
    }))
    .sort((a, b) => impacts.indexOf(a.impact) - impacts.indexOf(b.impact) || b.places - a.places);
}

export async function getIssue(id: string) {
  const { projectWhere } = await getWorkspace();
  const issue = await prisma.issue.findFirst({
    where: { id, project: projectWhere },
    include: {
      project: { select: { id: true, name: true, host: true } },
      route: { select: { id: true, url: true, metadata: true } },
      journey: { select: { id: true, name: true } },
      events: { orderBy: { createdAt: "asc" } },
      tickets: { include: { integration: { select: { id: true, name: true, kind: true } } } },
    },
  });
  if (!issue) notFound();
  const [viewport, environmentId, profileId] = issue.variant.split("|");
  const [seen, related, environment, profile, trackers] = await Promise.all([
    // The newest finding, for its element, capture and measured values.
    prisma.accessibilityViolation.findFirst({
      where: { issueId: id, scanJob: { status: "COMPLETED" } },
      orderBy: { scanJob: { createdAt: "desc" } },
      select: {
        id: true, nodes: true,
        scanJob: { select: { id: true, routeId: true, createdAt: true, screenshotUrl: true, thumbnailUrl: true, violationsScreenshotUrl: true } },
      },
    }),
    prisma.issue.findMany({
      where: { ruleId: issue.ruleId, id: { not: id }, project: projectWhere, status: { in: openStatuses } },
      orderBy: { count: "desc" },
      take: 8,
      select: rowSelect,
    }),
    environmentId ? prisma.environment.findUnique({ where: { id: environmentId }, select: { name: true } }) : null,
    profileId ? prisma.authProfile.findUnique({ where: { id: profileId }, select: { name: true } }) : null,
    prisma.integration.findMany({
      where: {
        organizationId: projectWhere.organizationId,
        enabled: true,
        kind: { in: ["GITHUB", "GITLAB", "JIRA", "LINEAR"] },
        OR: [{ projectId: null }, { projectId: issue.projectId }],
      },
      select: { id: true, name: true, kind: true },
    }),
  ]);
  return {
    ...issue, seen, related, trackers,
    viewport: viewport!, environment: environment?.name, profile: profile?.name,
  };
}
export { priorities };
