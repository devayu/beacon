"use client";

import Link from "next/link";
import { ArrowUpRight, ChevronDown } from "lucide-react";
import { isStandard, standards, type IssueStatus } from "@beacon/core";
import type { ReviewRule, ScanHistory } from "@/app/dal/overview/get-last-runs";
import type { WorkspaceRoute } from "@/app/dal/routes/get-routes";
import { setBaseline } from "@/app/actions/route/update-page-settings";
import { StatusTag } from "@/components/kit";
import { ActionButton } from "@/components/kit/form";
import { Markup } from "@/components/markup";

type Report = NonNullable<ScanHistory["report"]>;

/** Score and what changed since the last comparable scan. */
export function RunNote({ report, routeId }: { report: Report; routeId: string }) {
  const change = report.comparison;
  return (
    <>
      {report.score !== null && ` · Score ${report.score}`}
      {change && (
        <>
          {" · "}
          <Link href={`/routes/${routeId}/compare?before=${change.previousId}&after=${report.id}`} className="underline underline-offset-2">
            {change.added || change.resolved
              ? [change.added && `${change.added} new`, change.resolved && `${change.resolved} fixed`].filter(Boolean).join(", ")
              : "No change"}
          </Link>
        </>
      )}
    </>
  );
}

export function TriageLine({ issue }: { issue: { id: string; status: IssueStatus } }) {
  return (
    <p className="flex items-center gap-3">
      <StatusTag status={issue.status} />
      <Link href={"/issues/" + issue.id} className="quiet-link">
        Open issue <ArrowUpRight aria-hidden />
      </Link>
    </p>
  );
}

/** Things axe couldn't decide. They never cost points. */
export function LensReview({ rules }: { rules: ReviewRule[] }) {
  if (!rules.length) return null;
  return (
    <details className="ld-analysis lens-extra">
      <summary>
        <strong>Check by hand</strong>
        <span>{rules.length}</span>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <p>Beacon couldn’t decide these on its own. They don’t affect the score.</p>
      {rules.map((rule) => (
        <details key={rule.id} className="ld-details">
          <summary>
            {rule.help} ({rule.count})
          </summary>
          <p>
            {rule.description}.{" "}
            <a href={rule.helpUrl} target="_blank" rel="noreferrer" className="underline">
              Rule docs
            </a>
          </p>
          {rule.nodes.slice(0, 5).map((node, index) => (
            <Markup key={index} html={node.html} />
          ))}
        </details>
      ))}
    </details>
  );
}

export function LensDetails({ route, report, visitor }: { route: WorkspaceRoute; report: Report; visitor: boolean }) {
  const pinned = route.baselineScanId === report.id;
  return (
    <details className="ld-analysis lens-extra">
      <summary>
        <strong>About this scan</strong>
        <ChevronDown size={16} aria-hidden />
      </summary>
      <dl className="kv">
        <dt>Standard</dt>
        <dd>{isStandard(report.standard) ? standards[report.standard].name : report.standard}</dd>
        {report.engineVersion && (
          <>
            <dt>Engine</dt>
            <dd>{report.engineVersion}</dd>
          </>
        )}
        {report.environment && (
          <>
            <dt>Environment</dt>
            <dd>{report.environment}</dd>
          </>
        )}
        <dt>States tested</dt>
        <dd>{report.states.length ? report.states.join(", ") : "Page as loaded"}</dd>
      </dl>
      {!visitor && (
        <ActionButton permission="edit" action={() => setBaseline(route.id, pinned ? null : report.id)} done={pinned ? "Baseline removed" : "Baseline set"}>
          {pinned ? "Stop using as baseline" : "Use as baseline"}
        </ActionButton>
      )}
      {!visitor && <p className="mt-2">CI runs compare against the baseline. Without one, they use the latest earlier scan.</p>}
    </details>
  );
}
