"use client";
import Link from "next/link";
import { useState } from "react";
import type { WorkspaceRoute } from "@/app/dal/routes/get-routes";
import { ScanButton } from "@/components/dashboard/scan-button";
import { ScanTime } from "@/components/dashboard/scan-time";
import { SevDot } from "@/components/lens";
import { impacts } from "@/lib/issues";

export function PageCard({ route, index }: { route: WorkspaceRoute; index: number }) {
  const [broken, setBroken] = useState(false);
  const counts = impacts
    .map((impact) => ({
      impact,
      count: route.issues.filter((i) => i.impact === impact).length,
    }))
    .filter((c) => c.count);
  return (
    <article className="page-card surface rise" style={{ animationDelay: `${index * 50}ms` }}>
      <Link href={"/routes/" + route.id} className="page-card-link">
        <span className="page-thumb canvas-texture">
          {route.screenshotUrl && !broken ? (
            // eslint-disable-next-line @next/next/no-img-element -- authenticated capture
            <img src={route.screenshotUrl} alt="" onError={() => setBroken(true)} />
          ) : (
            <span className="page-thumb-empty mono">
              {route.scanning ? "Scanning…" : "No capture yet"}
            </span>
          )}
        </span>
        <span className="page-card-body">
          <b className="truncate">
            <bdi>{route.name}</bdi>
          </b>
          <small className="truncate">
            <bdi>{route.url}</bdi>
          </small>
        </span>
      </Link>
      <footer className="page-card-foot">
        <span className="flex flex-wrap items-center gap-3">
          {route.scannedAt ? (
            counts.length ? (
              counts.map((c) => (
                <span key={c.impact} className="page-count" data-sev={c.impact}>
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
            <span className="text-ink-3 text-[13px]">Not scanned</span>
          )}
          {route.scannedAt && (
            <span className="mono text-ink-4">
              <ScanTime date={route.scannedAt} />
            </span>
          )}
        </span>
        <ScanButton routeId={route.id} label={route.scannedAt ? "Rescan" : "Scan"} variant="ghost" />
      </footer>
    </article>
  );
}
