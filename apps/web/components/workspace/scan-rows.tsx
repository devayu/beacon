import Link from "next/link";
import { ChevronRight, Pause } from "lucide-react";
import { isViewport, viewports } from "@beacon/core";
import type { ScanRow } from "@/app/dal/history";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Score } from "@/components/kit";
import { SevDot } from "@/components/lens";

const triggers = { MANUAL: "Started by hand", SCHEDULE: "Scheduled", VERIFY: "Verifying a fix", API: "API", DEPLOY: "CI" };
const states: Record<string, string> = { FAILED: "Failed", BLOCKED: "Blocked", CANCELLED: "Cancelled" };

export function ScanRows({ scans, showWebsite }: { scans: ScanRow[]; showWebsite?: boolean }) {
  return (
    <ul className="rows">
      {scans.map((scan) => {
        const done = scan.status === "COMPLETED";
        const ended = done || !!states[scan.status];
        const change = scan.comparison;
        return (
          <li key={scan.id}>
            <Link
              className="row"
              data-wide
              href={`/routes/${scan.routeId}${done ? "?run=" + scan.id : ""}`}
            >
              {scan.paused ? (
                <Pause size={13} aria-hidden />
              ) : !ended ? (
                <span className="spinner" aria-hidden />
              ) : done ? (
                <i className="sev-dot" data-sev={scan.findings ? "" : "OK"} aria-hidden />
              ) : (
                <SevDot impact={scan.status === "CANCELLED" ? "MINOR" : "CRITICAL"} />
              )}
              <span className="min-w-0">
                <b>
                  <bdi>{scan.name}</bdi>
                </b>
                <small>
                  {scan.error && !done
                    ? `${states[scan.status] ?? "Problem"}. ${scan.error}`
                    : [
                        scan.paused ? "Paused" : !ended ? "In progress" : states[scan.status],
                        showWebsite && scan.website.name,
                        isViewport(scan.viewport) && viewports[scan.viewport].name,
                        scan.environment,
                        triggers[scan.trigger],
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                </small>
              </span>
              <span className="row-page">
                {done && (scan.findings ? `${scan.findings} ${scan.findings === 1 ? "finding" : "findings"}` : "Clean")}
                {done && change && (change.added > 0 || change.resolved > 0) && (
                  <small>
                    {[change.added > 0 && `${change.added} new`, change.resolved > 0 && `${change.resolved} fixed`].filter(Boolean).join(", ")}
                  </small>
                )}
              </span>
              <span className="row-page">{done && <Score value={scan.score} />}</span>
              <span className="row-meta">
                <ScanTime date={scan.createdAt} />
              </span>
              <ChevronRight className="row-arrow" aria-hidden />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
