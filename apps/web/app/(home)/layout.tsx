import { Toaster } from "@/components/ui/sonner";
import { WorkspaceShell } from "@/components/workspace/shell";
import { getRegisteredRoutes } from "@/app/dal/routes/get-routes";
import { getHistory } from "@/app/dal/overview/get-last-runs";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { impacts } from "@/lib/issues";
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
        user={{ name: user.name, email: user.email }}
        routes={routes.map((r) => ({
          id: r.id,
          name: r.name,
          url: r.url,
          scannedAt: r.scannedAt,
          scanning: r.scanning,
          failed: r.failed,
          impacts: r.issues
            .map((i) => i.impact)
            .sort((a, b) => impacts.indexOf(a) - impacts.indexOf(b)),
        }))}
        scans={scans}
      >
        {children}
      </WorkspaceShell>
      <Toaster closeButton />
    </>
  );
}
