import { appUrl, prisma } from "@beacon/db";
import { problem, withKey } from "@/lib/api";

export const GET = withKey<{ params: Promise<{ id: string }> }>(async ({ projectWhere }, _, { params }) => {
  const scan = await prisma.scanJob.findFirst({
    where: { id: (await params).id, route: { project: projectWhere } },
    select: {
      id: true, status: true, error: true, score: true, viewport: true, standard: true, comparison: true, createdAt: true, completedAt: true, runId: true, routeId: true,
      route: { select: { url: true } },
      violations: { orderBy: { impact: "desc" }, select: { ruleId: true, impact: true, help: true, helpUrl: true, tags: true, nodes: true } },
    },
  });
  if (!scan) return problem(404, "Scan not found.");
  const { route, routeId, violations, ...rest } = scan;
  return Response.json({ ...rest, url: route.url, violations, link: `${appUrl()}/routes/${routeId}?scan=${scan.id}` });
});
