import { notFound } from "next/navigation";
import { getEnvironments } from "@/app/dal/options";
import { getLastRuns } from "@/app/dal/overview/get-last-runs";
import { getRoute } from "@/app/dal/routes/get-routes";
import { RouteLens } from "@/components/lens/route-lens";

type Props = {
  params: Promise<{ routeId: string }>;
  searchParams: Promise<{ run?: string; scan?: string; issue?: string }>;
};
export async function generateMetadata({ params }: Props) {
  return { title: (await getRoute((await params).routeId))?.name ?? "Route" };
}
export default async function RoutePage({ params, searchParams }: Props) {
  const [{ routeId }, { run, scan, issue }] = await Promise.all([params, searchParams]);
  const wanted = run ?? scan;
  const route = await getRoute(routeId);
  if (!route) notFound();
  const [history, environments] = await Promise.all([
    getLastRuns(routeId, wanted),
    route.projectId ? getEnvironments(route.projectId) : [],
  ]);
  if (run && history.report?.id !== run) notFound();
  return (
    <RouteLens
      key={history.report?.id ?? route.id}
      route={route}
      history={history}
      issueId={issue}
      profiles={environments.flatMap((environment) =>
        environment.profiles.map((profile) => ({ value: profile.id, label: `${profile.name} (${environment.name})` })),
      )}
    />
  );
}
