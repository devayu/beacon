import Link from "next/link";
import { notFound } from "next/navigation";
import { impacts, isViewport, viewports } from "@beacon/core";
import { getComparison } from "@/app/dal/history";
import { getRoute } from "@/app/dal/routes/get-routes";
import { getLastRuns } from "@/app/dal/overview/get-last-runs";
import { CompareSelect } from "@/components/workspace/compare-select";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Empty, PageHead, Panel, Score, SevCounts, Stat } from "@/components/kit";
import { SevDot } from "@/components/lens";
import { pagePath } from "@/lib/url";

export const metadata = { title: "Compare scans" };

export default async function ComparePage({ params, searchParams }: { params: Promise<{ routeId: string }>; searchParams: Promise<{ before?: string; after?: string }> }) {
  const [{ routeId }, query] = await Promise.all([params, searchParams]);
  const route = await getRoute(routeId);
  if (!route) notFound();
  const { runs } = await getLastRuns(routeId);
  const after = query.after ?? runs[0]?.id ?? "";
  const before = query.before ?? runs.find((run) => run.id !== after && run.viewport === runs[0]?.viewport)?.id ?? "";
  const data = await getComparison(routeId, before, after);
  const name = pagePath(route.name, route.url);
  const options = runs.map((run) => ({
    id: run.id, at: run.createdAt.toISOString(),
    detail: [isViewport(run.viewport) && viewports[run.viewport].name, run.environment].filter(Boolean).join(", "),
  }));
  const total = (key: "added" | "resolved" | "unchanged") => data?.rows.reduce((sum, row) => sum + row[key], 0) ?? 0;
  return (
    <div className="ws-page">
      <PageHead
        crumbs={[{ label: route.projectName ?? "Website", href: "/websites/" + route.projectId }, { label: name, href: "/routes/" + routeId }]}
        title="Compare scans"
        detail="Matches each element by its markup, so moved elements don’t count as new."
      />
      {runs.length < 2 ? (
        <Empty title="Only one scan so far">Scan this page again to compare it.</Empty>
      ) : (
        <CompareSelect options={options} before={before} after={after} />
      )}
      {data && (
        <>
          {!data.comparable && (
            <p className="note">
              These scans used a different screen size, environment, profile or standard. Some differences come from that, not from the page.
            </p>
          )}
          <section className="stats" aria-label="Changes">
            <Stat label="New" value={total("added")} detail="elements" sev={total("added") ? "CRITICAL" : undefined} />
            <Stat label="Fixed" value={total("resolved")} detail="elements" sev={total("resolved") ? "OK" : undefined} />
            <Stat label="Unchanged" value={total("unchanged")} detail="elements" />
          </section>
          <div className="grid-2">
            {([["Before", data.before], ["After", data.after]] as const).map(([label, scan]) => (
              <Panel key={label} title={label} action={<Score value={scan.score} label />}>
                <Link href={`/routes/${routeId}?run=${scan.id}`} className="compare-shot canvas-texture well">
                  {/* eslint-disable-next-line @next/next/no-img-element -- authenticated capture */}
                  {scan.src ? <img src={scan.src} alt={`${label}: capture of ${name}`} /> : <span>No capture</span>}
                </Link>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-[13.5px] text-ink-3">
                  <SevCounts counts={scan.counts} empty="Clean" />
                  <ScanTime date={scan.createdAt} />
                </div>
              </Panel>
            ))}
          </div>
          <Panel title="By rule" flush>
            {data.rows.length ? (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Rule</th>
                      <th scope="col">New</th>
                      <th scope="col">Fixed</th>
                      <th scope="col">Unchanged</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows
                      .toSorted((a, b) => b.added - a.added || b.resolved - a.resolved || impacts.indexOf(a.impact) - impacts.indexOf(b.impact))
                      .map((row) => (
                        <tr key={row.rule}>
                          <td>
                            <span className="flex items-center gap-2">
                              <SevDot impact={row.impact} /> <b>{row.help}</b>
                            </span>
                          </td>
                          <td className="mono">{row.added || "–"}</td>
                          <td className="mono">{row.resolved || "–"}</td>
                          <td className="mono">{row.unchanged || "–"}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="panel-empty">Neither scan found anything.</p>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
