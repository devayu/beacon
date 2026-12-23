import type { WorkspaceRoute } from "@/app/dal/routes/get-routes";
import { impacts } from "./issues";

// Share lightweight page summaries between the index, switcher and cards.
export function workspacePage(route: WorkspaceRoute) {
  return {
    id: route.id,
    name: route.name,
    url: route.url,
    projectId: route.projectId,
    projectHost: route.projectHost,
    customName: route.customName,
    favicon: route.favicon,
    group: route.group,
    highPriority: route.highPriority,
    status: route.status,
    pattern: route.pattern,
    score: route.score,
    scannedAt: route.scannedAt,
    scanning: route.scanning,
    scanPaused: route.scanPaused,
    scanRevision: route.scanRevision,
    activeScanId: route.activeScanId,
    monitoringPaused: route.monitoringPaused,
    failed: route.failed,
    error: route.error,
    screenshotUrl: route.screenshotUrl,
    thumbnailUrl: route.thumbnailUrl,
    nextScanAt: route.nextScanAt,
    impacts: route.issues
      .map((issue) => issue.impact)
      .sort((a, b) => impacts.indexOf(a) - impacts.indexOf(b)),
  };
}

export type ShellRoute = ReturnType<typeof workspacePage>;
