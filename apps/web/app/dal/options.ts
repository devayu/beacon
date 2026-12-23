import "server-only";
import { prisma } from "@beacon/db";
import { getWorkspace } from "@/lib/workspace";

/** Environments and their profiles, without anything secret. */
export async function getEnvironments(websiteId: string) {
  const { projectWhere } = await getWorkspace();
  const rows = await prisma.environment.findMany({
    where: { projectId: websiteId, project: projectWhere },
    orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
    include: {
      profiles: { orderBy: { createdAt: "asc" }, include: { _count: { select: { routes: true, journeys: true } } } },
    },
  });
  return rows.map(({ headers, variables, profiles, ...environment }) => ({
    ...environment,
    hasHeaders: !!headers,
    hasVariables: !!variables,
    profiles: profiles.map(({ secret, session, _count, ...profile }) => ({
      ...profile,
      hasSecret: !!secret,
      signedIn: !!session && !!profile.sessionExpiresAt && profile.sessionExpiresAt > new Date(),
      used: _count.routes + _count.journeys,
    })),
  }));
}
export type EnvironmentCard = Awaited<ReturnType<typeof getEnvironments>>[number];
export type ProfileCard = EnvironmentCard["profiles"][number];

export async function getWebsiteOptions() {
  const { projectWhere } = await getWorkspace();
  const rows = await prisma.project.findMany({
    where: { AND: [projectWhere, { archivedAt: null }] },
    orderBy: { host: "asc" },
    select: { id: true, name: true, host: true },
  });
  return rows.map(({ id, name, host }) => ({ value: id, label: name || host }));
}
