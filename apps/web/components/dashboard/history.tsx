import Link from "next/link";
import { ChevronRight, Pause } from "lucide-react";
import type { getHistory } from "@/app/dal/overview/get-last-runs";
import { SevDot } from "@/components/lens";
import { ScanTime } from "./scan-time";

export function History({
  scans,
}: {
  scans: Awaited<ReturnType<typeof getHistory>>["scans"];
}) {
  if (!scans.length)
    return (
      <div className="surface p-8 text-center text-ink-3">
        <h2 className="text-lg text-ink">No scans yet</h2>
        <p className="mt-1">
          <Link href="/routes" className="underline">
            Choose a page to scan
          </Link>
        </p>
      </div>
    );
  return (
    <div className="rows surface">
      {scans.map((s, n) => {
        const done = s.status === "COMPLETED";
        const failed = s.status === "FAILED";
        return (
          <Link
            className="row rise"
            style={{ animationDelay: `${Math.min(n, 12) * 25}ms` }}
            key={s.id}
            href={`/routes/${s.routeId}${done ? "?run=" + s.id : ""}`}
          >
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
            <span className="min-w-0">
              <b>
                <bdi>{s.name}</bdi>
              </b>
              <small>
                {s.paused
                  ? "Paused"
                  : done
                    ? "Completed"
                    : failed
                      ? "Failed · open to retry"
                      : "In progress"}
              </small>
            </span>
            <span className="row-page">
              {done
                ? s.count
                  ? `${s.count} ${s.count === 1 ? "finding" : "findings"}`
                  : "Clean"
                : "—"}
            </span>
            <span className="row-meta mono">
              <ScanTime date={s.createdAt} />
            </span>
            <ChevronRight className="row-arrow" />
          </Link>
        );
      })}
    </div>
  );
}
