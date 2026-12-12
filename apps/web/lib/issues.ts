import type { WorkspaceRoute } from "@/app/dal/routes/get-routes";

export const impacts = ["CRITICAL", "SERIOUS", "MODERATE", "MINOR"] as const;
export type Impact = (typeof impacts)[number];
export const impactNames = {
  CRITICAL: "Critical",
  SERIOUS: "Serious",
  MODERATE: "Moderate",
  MINOR: "Minor",
};
export type Issue = WorkspaceRoute["issues"][number];
export function latestIssues(routes: WorkspaceRoute[]) {
  return routes
    .flatMap((route) =>
      route.issues.map((issue) => ({
        ...issue,
        routeId: route.id,
        routeName: route.name,
      }))
    )
    .sort(
      (a, b) =>
        impacts.indexOf(a.impact) - impacts.indexOf(b.impact) ||
        b.count - a.count
    );
}
export function impactCounts(issues: Issue[]) {
  return impacts.map((impact) => ({
    impact,
    count: issues.filter((issue) => issue.impact === impact).length,
  }));
}
