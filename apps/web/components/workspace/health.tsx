import Link from "next/link";
import type { getAnalytics } from "@/app/dal/analytics";
import { MoreLink, Panel, plural, ScoreRing } from "@/components/kit";
import { SevDot } from "@/components/lens";
import { impactNames } from "@/lib/issues";

/** The score and what's open. The history behind it lives in Analytics. */
export function HealthPanel({
  data,
  title,
  target = null,
  issues,
  analytics,
}: {
  data: Awaited<ReturnType<typeof getAnalytics>>;
  title: string;
  target?: number | null;
  /** Where the open issues are listed. */
  issues: string;
  analytics: string;
}) {
  const { score, previous, pages, severity } = data;
  const change = score !== null && previous !== null ? score - previous : 0;
  return (
    <Panel
      title={title}
      detail={
        score === null
          ? "Scan a page to get a score."
          : [
              pages.scanned === pages.total ? `Average of ${plural(pages.total, "page")}.` : `${pages.scanned} of ${plural(pages.total, "page")} scanned.`,
              change !== 0 && `${change > 0 ? "Up" : "Down"} ${Math.abs(change)} in 30 days.`,
              target !== null && (score >= target ? `Target ${target} met.` : `${target - score} below the target of ${target}.`),
            ]
              .filter(Boolean)
              .join(" ")
      }
      action={<MoreLink href={analytics}>Analytics</MoreLink>}
    >
      <div className="health-now">
        <ScoreRing value={score} />
        <ul aria-label="Open issues by severity">
          {severity.map(({ impact, count }) => (
            <li key={impact}>
              <Link href={`${issues}?impact=${impact}`} data-zero={!count}>
                <SevDot impact={impact} />
                {impactNames[impact]}
                <b>{count}</b>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </Panel>
  );
}
