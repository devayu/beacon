import { defaultStandard, isStandard, isViewport, scanVariant, type Viewport } from "@beacon/core";
import type { Prisma, ScanTrigger } from "../generated/prisma";

/** What a page needs to know before it can be scanned. */
export const scanPlanSelect = {
  id: true,
  viewports: true,
  profileId: true,
  profile: { select: { environmentId: true } },
  project: { select: { viewports: true, standard: true } },
} satisfies Prisma.RouteSelect;
type PlannedRoute = Prisma.RouteGetPayload<{ select: typeof scanPlanSelect }>;

export function pageViewports(route: Pick<PlannedRoute, "viewports" | "project">): Viewport[] {
  const own = route.viewports.length ? route.viewports : (route.project?.viewports ?? []);
  const chosen = [...new Set(own)].filter(isViewport);
  return chosen.length ? chosen : ["desktop"];
}

/** Queues one scan per screen size. The first is the page's main report. */
export async function queueScans(
  tx: Prisma.TransactionClient,
  routes: PlannedRoute[],
  options: {
    userId: string | null;
    trigger: ScanTrigger;
    runId?: string;
    /** Scan somewhere other than the page's own environment. */
    environmentId?: string;
    /** The run scans a preview address, so no page's report may change. */
    preview?: boolean;
  },
) {
  const now = Date.now();
  const rows = routes.flatMap((route) => {
    const standard = isStandard(route.project?.standard) ? route.project!.standard : defaultStandard;
    const environmentId = options.environmentId ?? route.profile?.environmentId ?? null;
    // A profile only signs in to the environment it belongs to.
    const profileId = route.profile?.environmentId === environmentId ? route.profileId : null;
    return pageViewports(route).map((viewport, i) => ({
      routeId: route.id,
      userId: options.userId,
      trigger: options.trigger,
      runId: options.runId,
      viewport,
      main: i === 0 && !options.environmentId && !options.preview,
      standard,
      environmentId,
      profileId,
      variant: scanVariant({ viewport, environmentId, profileId, standard }),
      createdAt: new Date(now - i),
      dispatchPending: true,
    }));
  });
  return tx.scanJob.createManyAndReturn({ data: rows, select: { id: true, routeId: true, viewport: true } });
}
