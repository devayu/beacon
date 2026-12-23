import "server-only";
import { prisma } from "@beacon/db";
import { getViewer } from "./get-session";

/** Whoever can open the report can open its captures: the workspace's members
 * with access to that website, or the visitor who ran the scan. */
export async function capturesWhere() {
  const user = await getViewer();
  if (!user) return null;
  if (user.isAnonymous) return { scan: { userId: user.id }, project: null };
  const members = await prisma.member.findMany({
    where: { userId: user.id },
    select: { organizationId: true, role: true, projectIds: true },
  });
  const project = {
    OR: members.map(({ organizationId, role, projectIds }) => ({
      organizationId,
      ...(role !== "OWNER" && projectIds.length ? { id: { in: projectIds } } : {}),
    })),
  };
  return { scan: { route: { project } }, project };
}
