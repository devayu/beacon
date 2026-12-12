"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronDown, Pause } from "lucide-react";
import type { getHistory } from "@/app/dal/overview/get-last-runs";
import { SevDot } from "@/components/lens";
import { ScanTime } from "@/components/dashboard/scan-time";

export function RecentScans({
  scans: recent,
  onNavigate,
}: {
  onNavigate: () => void;
  scans: Awaited<ReturnType<typeof getHistory>>["scans"];
}) {
  const [recentOpen, setRecentOpen] = useState(false);
  if (!recent.length) return null;
  return (
    <section
      aria-labelledby="recent-scans"
      className="ws-recent"
      data-closed={!recentOpen}
    >
      <h2 id="recent-scans">
        <button
          type="button"
          className="ws-group-head"
          aria-expanded={recentOpen}
          aria-controls="recent-scan-list"
          onClick={() => setRecentOpen((open) => !open)}
        >
          Recent scans
          <ChevronDown className="ws-chev" aria-hidden />
        </button>
      </h2>
      <div className="ws-group-rows" id="recent-scan-list" inert={!recentOpen}>
        <div>
          {recent.map((s) => {
            const done = s.status === "COMPLETED";
            const failed = s.status === "FAILED";
            return (
              <Link
                key={s.id}
                onClick={onNavigate}
                className="ws-row"
                href={`/routes/${s.routeId}${done ? "?run=" + s.id : ""}`}
              >
                <span className="ws-row-status">
                  {s.paused ? (
                    <Pause size={14} aria-hidden />
                  ) : done ? (
                    s.count ? (
                      <i className="sev-dot" data-sev="" aria-hidden="true" />
                    ) : (
                      <SevDot impact="OK" />
                    )
                  ) : failed ? (
                    <SevDot impact="CRITICAL" />
                  ) : (
                    <span className="spinner" />
                  )}
                </span>
                <span className="min-w-0">
                  <b className="truncate">
                    <bdi>{s.name}</bdi>
                  </b>
                  <small>
                    <ScanTime date={s.createdAt} short /> ·{" "}
                    {s.paused
                      ? "paused"
                      : done
                        ? s.count
                          ? `${s.count} found`
                          : "clean"
                        : failed
                          ? "failed"
                          : "running"}
                  </small>
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
