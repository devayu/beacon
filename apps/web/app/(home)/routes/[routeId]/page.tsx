import { getRegisteredRoutes } from "@/app/dal/routes/get-routes";
import { getLastRuns } from "@/app/dal/overview/get-last-runs";
import { RouteLens } from "@/components/lens/route-lens";
import { notFound } from "next/navigation";

type Props = {
  params: Promise<{ routeId: string }>;
  searchParams: Promise<{ run?: string; issue?: string }>;
};
async function findRoute(params: Props["params"]) {
  const { routeId } = await params;
  return (await getRegisteredRoutes()).find((route) => route.id === routeId);
}
export async function generateMetadata({ params }: Props) {
  return { title: (await findRoute(params))?.name ?? "Route" };
}
export default async function RoutePage({ params, searchParams }: Props) {
  const [{ routeId }, { run, issue }] = await Promise.all([params, searchParams]);
  const [route, history] = await Promise.all([
    findRoute(params),
    getLastRuns(routeId, run),
  ]);
  if (!route || (run && history.report?.id !== run)) notFound();
  return (
    <RouteLens
      key={history.report?.id ?? route.id}
      route={route}
      history={history}
      issueId={issue}
    />
  );
}
