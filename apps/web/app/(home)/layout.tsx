import { getHistory } from "@/app/dal/overview/get-last-runs";
import { Toaster } from "@/components/ui/sonner";
import { WorkspaceShell } from "@/components/workspace/shell";
import { getRegisteredRoutes } from "@/app/dal/routes/get-routes";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { workspacePage } from "@/lib/workspace-page";
import "./workspace.css";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [routes, user, { scans }] = await Promise.all([
    getRegisteredRoutes(),
    checkUnauthorizedAccess(),
    getHistory(1, 4),
  ]);
  return (
    <>
      <WorkspaceShell
        scans={scans}
        user={{ name: user.name, email: user.email }}
        routes={routes.map(workspacePage)}
      >
        {children}
      </WorkspaceShell>
      <Toaster closeButton position="bottom-right" />
    </>
  );
}
