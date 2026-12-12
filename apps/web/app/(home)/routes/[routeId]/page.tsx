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
  const route = await findRoute(params);
  if (!route) notFound();
  const { run, issue } = await searchParams;
  const history = await getLastRuns(route.id, run);
  if (run && history.report?.id !== run) notFound();
  return (
    <RouteLens
      key={(history.report?.id ?? "none") + (issue ?? "")}
      route={route}
      history={history}
      issueId={issue}
    />
  );
}
