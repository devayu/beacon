import type { WorkspaceRoute } from "@/app/dal/routes/get-routes";
import { impacts } from "./issues";

// Share lightweight page summaries between the index, switcher and cards.
export function workspacePage(route: WorkspaceRoute) {
  return {
    id: route.id,
    name: route.name,
    url: route.url,
    projectHost: route.projectHost,
    customName: route.customName,
    favicon: route.favicon,
    scannedAt: route.scannedAt,
    scanning: route.scanning,
    scanPaused: route.scanPaused,
    scanRevision: route.scanRevision,
    activeScanId: route.activeScanId,
    monitoringPaused: route.monitoringPaused,
    lastPage: route.lastPage,
    failed: route.failed,
    screenshotUrl: route.screenshotUrl,
    thumbnailUrl: route.thumbnailUrl,
    nextScanAt: route.nextScanAt,
    impacts: route.issues
      .map((issue) => issue.impact)
      .sort((a, b) => impacts.indexOf(a) - impacts.indexOf(b)),
  };
}

export type ShellRoute = ReturnType<typeof workspacePage>;
