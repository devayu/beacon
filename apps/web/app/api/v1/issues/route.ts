import { impacts, issueStatuses, openStatuses } from "@beacon/core";
import { appUrl, prisma } from "@beacon/db";
import { pageOf, problem, withKey } from "@/lib/api";

const size = 100;

export const GET = withKey(async ({ projectWhere }, request) => {
  const { params, page, skip, take } = pageOf(request, size);
  const website = params.get("website");
  const status = params.get("status") ?? "open";
  const impact = params.get("impact")?.toUpperCase();
  const statuses = status === "open" ? openStatuses : issueStatuses.filter((name) => name === status.toUpperCase());
  if (!statuses.length) return problem(400, `status must be open or one of ${issueStatuses.join(", ")}.`);
  const chosen = impacts.find((name) => name === impact);
  if (impact && !chosen) return problem(400, `impact must be one of ${impacts.join(", ")}.`);
  const where = {
    project: { AND: [projectWhere, website ? { OR: [{ id: website }, { host: website }] } : {}] },
    status: { in: statuses }, ...(chosen ? { impact: chosen } : {}),
  };
  const [total, issues] = await Promise.all([
    prisma.issue.count({ where }),
    prisma.issue.findMany({
      where, skip, take, orderBy: [{ impact: "desc" }, { id: "asc" }],
      select: {
        id: true, ruleId: true, help: true, helpUrl: true, impact: true, status: true, priority: true, place: true, count: true,
        selector: true, tags: true, labels: true, dueAt: true, firstSeenAt: true, lastSeenAt: true, project: { select: { id: true, host: true } },
      },
    }),
  ]);
  return Response.json({
    total, page, pages: Math.max(1, Math.ceil(total / size)),
    issues: issues.map(({ project, ...issue }) => ({ ...issue, website: project, link: `${appUrl()}/issues/${issue.id}` })),
  });
});
