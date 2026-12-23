import Link from "next/link";
import type { CiRun } from "@/app/dal/history";
import { ScanTime } from "@/components/dashboard/scan-time";
import { plural, RowArrow, Score } from "@/components/kit";
import { SevDot } from "@/components/lens";

export function CiRuns({ runs, websiteId, open }: { runs: CiRun[]; websiteId: string; open: boolean }) {
  return (
    <ul className="list">
      {runs.map((run) => {
        const status = !run.finishedAt ? "Running" : run.passed ? "Passed" : "Failed";
        const body = (
          <>
            {run.finishedAt ? <SevDot impact={run.passed ? "OK" : "CRITICAL"} /> : <span className="spinner" aria-hidden />}
            <span className="grow">
              <b>
                {status}
                {run.label ? `: ${run.label}` : ""}
              </b>
              <small>
                {[run.ref, run.commit?.slice(0, 7), plural(run._count.scans, "scan"), run.baseUrl].filter(Boolean).join(" · ")}
                {!open && run.result?.reasons.length ? ` · ${run.result.reasons.join(". ")}` : ""}
              </small>
            </span>
            {run.result && <Score value={run.result.score} />}
            <ScanTime date={run.createdAt} />
          </>
        );
        return (
          <li key={run.id}>
            {open ? (
              <div className="w-full">
                <div className="flex items-center gap-3">{body}</div>
                {run.result && run.result.reasons.length > 0 && (
                  <ul className="note mt-3 grid gap-1">
                    {run.result.reasons.map((reason) => (
                      <li key={reason}>{reason}</li>
                    ))}
                  </ul>
                )}
                <Link href={`/websites/${websiteId}/scans`} className="quiet-link mt-3 w-fit">
                  Back to every scan
                </Link>
              </div>
            ) : (
              <Link href={`/websites/${websiteId}/scans?run=${run.id}`} className="site-link">
                {body}
                <RowArrow />
              </Link>
            )}
          </li>
        );
      })}
    </ul>
  );
}
