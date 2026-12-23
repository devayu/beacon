"use client";
import Link, { useLinkStatus } from "next/link";
import { ReportLabel } from "@/components/screen-transition";
import { ManageActions } from "./manage-actions";
import { cardTitle } from "@/lib/url";
import { ImageOff, ScanLine } from "lucide-react";
import { useState } from "react";
import { preload } from "react-dom";
import type { ShellRoute } from "@/lib/workspace-page";
import { ScanButton } from "@/components/dashboard/scan-button";
import { ScanTime } from "@/components/dashboard/scan-time";
import { ReededGlass, SevDot, type GlassState } from "@/components/lens";
import { impacts } from "@/lib/issues";
import { Score } from "@/components/kit";
import { Checkbox } from "@/components/ui/checkbox";

function OpeningPage() {
  const { pending } = useLinkStatus();
  return pending ? (
    <span className="opening-page" role="status">
      <span className="spinner" aria-hidden />
      <span className="sr-only">Opening page…</span>
    </span>
  ) : null;
}

// Start fetching the full capture alongside navigation, only for the chosen page.
export function preloadReport(route: ShellRoute) {
  if (route.screenshotUrl)
    preload(route.screenshotUrl, { as: "image", fetchPriority: "high" });
}

function PageCard({ route }: { route: ShellRoute }) {
  const { prefix, label } = cardTitle(route);
  const [failed, setFailed] = useState<string[]>([]);
  const preview = [route.thumbnailUrl, route.screenshotUrl].find(
    (url) => url && !failed.includes(url),
  );
  const broken = !preview && !!(route.thumbnailUrl || route.screenshotUrl);
  const counts = impacts
    .map((impact) => ({
      impact,
      count: route.impacts.filter((value) => value === impact).length,
    }))
    .filter((c) => c.count);
  // Glass while Beacon is looking at the page; frost while it's on hold.
  const glass: GlassState = route.scanning
    ? preview
      ? "scan"
      : "load"
    : preview && (route.scanPaused || route.monitoringPaused)
      ? "frost"
      : "off";
  return (
    <article className="page-card surface">
      <Link
        href={"/routes/" + route.id}
        className="page-card-link"
        onNavigate={() => preloadReport(route)}
      >
        <span className="page-thumb canvas-texture">
          {preview && (
            // eslint-disable-next-line @next/next/no-img-element -- authenticated capture
            <img
              loading="lazy"
              decoding="async"
              src={preview}
              alt={`Capture of ${route.name}`}
              onError={() => setFailed((urls) => [...urls, preview])}
            />
          )}
          <ReededGlass state={glass} flutes={12} />
          {preview ? (
            route.scanning && (
              <span className="page-thumb-label">Scanning…</span>
            )
          ) : (
            <span className="page-thumb-empty mono">
              {route.scanning ? null : broken ? <ImageOff /> : <ScanLine />}
              {route.scanPaused
                ? "Scan paused"
                : route.scanning
                  ? "Scanning…"
                  : broken
                    ? "Capture unavailable"
                    : "No capture yet"}
            </span>
          )}
        </span>
        <span className="page-card-body">
          <b className="truncate">
            <ReportLabel pageId={route.id}>
              {prefix && <span className="page-directory">{prefix}</span>}
              {label}
            </ReportLabel>
          </b>
          <small className="truncate">
            <bdi>{route.url}</bdi>
          </small>
          {(route.group || route.highPriority || route.pattern || route.status !== "ACTIVE") && (
            <small className="truncate">
              {[
                route.status === "PAUSED" && "Paused",
                route.status === "ARCHIVED" && "Archived",
                route.highPriority && "High priority",
                route.group,
                route.pattern && "Stands for " + route.pattern,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          )}
          {route.nextScanAt && (
            <small className="truncate">
              {route.monitoringPaused
                ? "Monitoring paused"
                : "Monitoring · Next scan " +
                  route.nextScanAt
                    .toISOString()
                    .slice(0, 16)
                    .replace("T", " ") +
                  " UTC"}
            </small>
          )}
        </span>
        <OpeningPage />
      </Link>
      <footer className="page-card-foot">
        <div className="page-card-status">
          <div className="flex flex-wrap items-center gap-3">
            {route.scannedAt ? (
              counts.length ? (
                counts.map((c) => (
                  <span
                    key={c.impact}
                    className="page-count"
                    data-sev={c.impact}
                  >
                    <SevDot impact={c.impact} />
                    <b>{c.count}</b>
                    <span className="sr-only">{c.impact.toLowerCase()}</span>
                  </span>
                ))
              ) : (
                <span className="page-count" data-sev="OK">
                  <SevDot impact="OK" /> Clean
                </span>
              )
            ) : (
              <span className="text-ink-3 text-[13px]">
                {route.scanPaused
                  ? "Scan paused"
                  : route.scanning
                    ? "Scan in progress"
                    : route.failed
                      ? (route.error ?? "Scan failed")
                      : "Not scanned"}
              </span>
            )}
          </div>
          {route.scannedAt && (
            <span className="flex items-center gap-3">
              <Score value={route.score} />
              <ScanTime date={route.scannedAt} />
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <ScanButton
            routeId={route.id}
            state={route}
            label={route.scannedAt ? "Rescan" : "Scan page"}
            variant="secondary"
          />
          <ManageActions
            target={{
              kind: "page",
              id: route.id,
              name: route.url,
            }}
          />
        </div>
      </footer>
    </article>
  );
}

export function ProjectCardList({
  pages,
  selected,
  onSelect,
}: {
  pages: ShellRoute[];
  selected?: Set<string>;
  onSelect?: (id: string, checked: boolean) => void;
}) {
  return (
    <ul className="page-grid">
      {pages.map((page) => (
        <li key={page.id} id={"page-" + page.id} className="page-item">
          {onSelect && (
            <Checkbox
              aria-label={"Select " + page.name}
              checked={selected?.has(page.id)}
              onCheckedChange={(checked) => onSelect(page.id, checked === true)}
            />
          )}
          <PageCard route={page} />
        </li>
      ))}
    </ul>
  );
}
