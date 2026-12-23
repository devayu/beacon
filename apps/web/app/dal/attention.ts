import "server-only";
import { openStatuses } from "@beacon/core";
import { prisma } from "@beacon/db";
import { getRegisteredRoutes } from "@/app/dal/routes/get-routes";
import { pagePath } from "@/lib/url";
import { getWorkspace } from "@/lib/workspace";

export type Attention = { key: string; title: string; detail: string; href: string };

/** Things that stop Beacon from working, then work that is late. */
export async function getAttention(websiteId?: string): Promise<Attention[]> {
  const { projectWhere, user, can } = await getWorkspace();
  const project = { AND: [projectWhere, { archivedAt: null }, websiteId ? { id: websiteId } : {}] };
  const open = { project, status: { in: openStatuses } };
  const [routes, profiles, overdue, mine, verify, integrations] = await Promise.all([
    getRegisteredRoutes(),
    prisma.authProfile.findMany({
      where: { status: "FAILED", environment: { project } },
      take: 4,
      select: { id: true, name: true, error: true, environment: { select: { projectId: true, name: true } } },
    }),
    prisma.issue.count({ where: { ...open, dueAt: { lt: new Date() } } }),
    prisma.issue.count({ where: { ...open, assigneeId: user.id } }),
    prisma.issue.count({ where: { project, status: "PENDING_VERIFICATION" } }),
    websiteId || !can("secrets")
      ? []
      : prisma.integration.findMany({
          where: { organizationId: projectWhere.organizationId, enabled: true, lastError: { not: null } },
          take: 3,
          select: { id: true, name: true, lastError: true },
        }),
  ]);
  const failed = routes.filter((route) => route.failed && (!websiteId || route.projectId === websiteId));
  const issues = websiteId ? `/websites/${websiteId}/issues` : "/issues";
  return [
    ...profiles.map((profile) => ({
      key: profile.id, title: `${profile.name} can’t sign in`, detail: profile.error ?? `Check it in ${profile.environment.name}.`,
      href: `/websites/${profile.environment.projectId}/environments`,
    })),
    ...failed.slice(0, 4).map((route) => ({
      key: route.id, title: `${pagePath(route.name, route.url)} couldn’t be scanned`, detail: route.error ?? "Open the page to try again.", href: "/routes/" + route.id,
    })),
    ...integrations.map((item) => ({ key: item.id, title: `${item.name} isn’t working`, detail: item.lastError!, href: "/integrations" })),
    ...(overdue ? [{ key: "due", title: `${overdue} ${overdue === 1 ? "issue is" : "issues are"} overdue`, detail: "Past the due date and still open.", href: issues + "?sort=due" }] : []),
    ...(verify ? [{ key: "verify", title: `${verify} ${verify === 1 ? "fix is" : "fixes are"} ready to verify`, detail: "Scan again to confirm.", href: issues + "?status=PENDING_VERIFICATION" }] : []),
    ...(mine ? [{ key: "mine", title: `${mine} ${mine === 1 ? "issue is" : "issues are"} assigned to you`, detail: "Open issues with your name on them.", href: issues + "?assignee=me" }] : []),
  ];
}
