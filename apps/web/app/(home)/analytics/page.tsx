import { impacts } from "@beacon/core";
import { getAnalytics } from "@/app/dal/analytics";
import { getWebsiteOptions } from "@/app/dal/options";
import { BarList, Empty, PageHead, Panel, plural, ScoreRing, Stat } from "@/components/kit";
import { PairBars, Trend } from "@/components/kit/trend";
import { QuerySelect } from "@/components/workspace/query-select";
import { impactNames } from "@/lib/issues";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ website?: string; range?: string }> }) {
  const query = await searchParams;
  const websites = await getWebsiteOptions();
  const website = websites.find((item) => item.value === query.website)?.value;
  const days = [7, 30, 90, 365].find((value) => String(value) === query.range) ?? 90;
  const data = await getAnalytics(website, days);
  const issues = website ? `/websites/${website}/issues` : "/issues";
  const link = (params: string) => `${issues}?${params}`;
  return (
    <div className="ws-page">
      <PageHead title="Analytics" detail="How accessibility is changing, and what is holding it back.">
        {websites.length > 1 && <QuerySelect name="website" label="Website" fallback="all" options={[{ value: "all", label: "Every website" }, ...websites]} />}
        <QuerySelect name="range" label="Period" fallback="90" options={[{ value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }, { value: "365", label: "Last year" }]} />
      </PageHead>
      {!data.pages.scanned && !data.open ? (
        <Empty title="Nothing to measure yet">Scan a page and its numbers start here.</Empty>
      ) : (
        <>
          <Panel title="Health over time" detail="The average page score. High priority pages count twice.">
            <div className="health">
              <ScoreRing value={data.score} />
              <Trend points={data.trend} label={`Health score, last ${days} days`} max={100} />
            </div>
          </Panel>
          <section className="stats" aria-label="Summary">
            <Stat label="Open issues" value={data.open} href={issues} />
            <Stat label="Found" value={data.added} detail={`in ${days} days`} />
            <Stat label="Resolved" value={data.resolved} detail={`in ${days} days`} />
            <Stat label="Average time to fix" value={data.fixTime === null ? "–" : `${data.fixTime} d`} detail={data.fixTime === null ? "Nothing resolved yet" : "from found to resolved"} />
            <Stat label="Came back" value={data.recurring} detail="reopened at least once" />
          </section>
          <div className="grid-2">
            <Panel title="Found and resolved"><PairBars rows={data.flow} names={["Found", "Resolved"]} /></Panel>
            <Panel title="Open by severity">
              <BarList empty="Nothing open." rows={data.severity.map(({ impact, count }) => ({ key: impact, label: impactNames[impact], value: count, sev: impact, href: link("impact=" + impact) }))} />
            </Panel>
            <Panel title="Open by category">
              <BarList empty="Nothing open." rows={data.categories.map((row) => ({ key: row.key, label: row.name, value: row.value, href: link("category=" + row.key) }))} />
            </Panel>
            <Panel title="Open by WCAG criterion">
              <BarList empty="No open issue breaks a WCAG criterion." rows={data.criteria.map((row) => ({ key: row.id, label: `${row.id} ${row.name}`, note: "Level " + row.level, value: row.value, href: link("criterion=" + row.id) }))} />
            </Panel>
            <Panel title="Most widespread" detail="By number of pages. Often one shared component.">
              <BarList empty="Nothing open." rows={data.rules.map((row) => ({ key: row.rule, label: row.help, value: row.places, sev: row.impact, href: link("rule=" + row.rule) }))} />
            </Panel>
            <Panel title="Age of open issues">
              <BarList empty="Nothing open." rows={data.open ? data.ages.map((row) => ({ key: row.label, label: row.label, value: row.value, href: link("sort=oldest") })) : []} />
            </Panel>
            <Panel title="Time to fix by severity" flush>
              <table className="data-table">
                <thead><tr><th scope="col">Severity</th><th scope="col">Average</th><th scope="col">Resolved</th></tr></thead>
                <tbody>
                  {impacts.map((impact) => {
                    const row = data.fixTimeByImpact.find((item) => item.impact === impact)!;
                    return <tr key={impact}><td>{impactNames[impact]}</td><td className="mono">{row.days === null ? "–" : row.days + " d"}</td><td className="mono">{row.count}</td></tr>;
                  })}
                </tbody>
              </table>
            </Panel>
            <Panel title="Coverage" detail="What was tested, so a good score isn’t mistaken for a full audit.">
              <dl className="kv">
                <dt>Pages</dt><dd>{data.pages.scanned} of {data.pages.total} scanned</dd>
                <dt>Scans</dt><dd>{data.scans.total ? `${plural(data.scans.total, "scan")}, ${data.scans.successRate}% succeeded` : "None in this period"}</dd>
                <dt>Journeys</dt><dd>{data.journeys || "None set up"}</dd>
                <dt>Manual checks</dt><dd>{data.assessed ? plural(data.assessed, "signed-off assessment") : "No signed-off assessment"}</dd>
              </dl>
            </Panel>
          </div>
        </>
      )}
    </div>
  );
}
