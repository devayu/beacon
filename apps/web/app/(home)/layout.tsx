import { grantsFor } from "@beacon/core";
import { prisma } from "@beacon/db";
import { getRegisteredRoutes } from "@/app/dal/routes/get-routes";
import { Toaster } from "@/components/ui/sonner";
import { WorkspaceShell } from "@/components/workspace/shell";
import { pageUse } from "@/lib/page-limit";
import { getWorkspace } from "@/lib/workspace";
import { workspacePage } from "@/lib/workspace-page";
import "./kit.css";
import "./workspace.css";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const workspace = await getWorkspace();
  const project = { AND: [workspace.projectWhere, { archivedAt: null }] };
  const recent = { gt: new Date(Date.now() - 20 * 60_000) };
  const [routes, websites, journeys, checks, use] = await Promise.all([
    getRegisteredRoutes(),
    prisma.project.findMany({
      where: project,
      orderBy: { host: "asc" },
      select: { id: true, name: true, host: true },
    }),
    prisma.journeyRun.count({
      where: { status: { in: ["PENDING", "SCANNING"] }, updatedAt: recent, journey: { project } },
    }),
    prisma.authProfile.count({
      where: {
        environment: { project },
        OR: [{ checkPending: true }, { status: "CHECKING" }],
      },
    }),
    pageUse(workspace),
  ]);
  const { organization, role, all, user } = workspace;
  return (
    <>
      <WorkspaceShell
        user={{ name: user.name, email: user.email }}
        workspace={{ id: organization.id, name: organization.name, role }}
        workspaces={all}
        can={grantsFor(role)}
        use={use}
        busy={journeys + checks > 0}
        websites={websites.map(({ name, ...site }) => ({ ...site, name: name || site.host }))}
        routes={routes.map(workspacePage)}
      >
        {children}
      </WorkspaceShell>
      <Toaster closeButton position="bottom-right" />
    </>
  );
}
