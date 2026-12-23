import { appUrl, endedStatuses, prisma } from "@beacon/db";
import { problem, withKey } from "@/lib/api";

export const GET = withKey<{ params: Promise<{ id: string }> }>(async ({ projectWhere }, _, { params }) => {
  const run = await prisma.scanRun.findFirst({
    where: { id: (await params).id, project: projectWhere },
    include: { scans: { select: { id: true, status: true, viewport: true, route: { select: { url: true } } } } },
  });
  if (!run) return problem(404, "Run not found.");
  return Response.json({
    id: run.id,
    status: run.finishedAt ? "finished" : "running",
    passed: run.passed,
    progress: { done: run.scans.filter((scan) => endedStatuses.includes(scan.status)).length, total: run.scans.length },
    label: run.label, commit: run.commit, ref: run.ref, createdAt: run.createdAt, finishedAt: run.finishedAt,
    ...(run.result && typeof run.result === "object" ? run.result : {}),
    link: `${appUrl()}/websites/${run.projectId}/scans?run=${run.id}`,
  });
});
