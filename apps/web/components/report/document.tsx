import { categories, impacts, scoreLabel, statusNames, viewports, type Impact } from "@beacon/core";
import { reportKinds, type ReportData } from "@beacon/db";
import { BarList, plural, Score, ScoreRing, SevCounts, Stat } from "@/components/kit";
import { Trend } from "@/components/kit/trend";
import { SevDot } from "@/components/lens";
import { impactNames } from "@/lib/issues";
import "./report.css";

const day = (value: string) => new Intl.DateTimeFormat("en", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value));
const verdicts = { PASS: "Pass", FAIL: "Fail", NOT_APPLICABLE: "Doesn’t apply" };
type Row = ReportData["issues"][number];

/** One layout for the workspace, the shared link and paper. */
export function ReportDocument({ title, data, logo }: { title: string; data: ReportData; logo?: string | null }) {
  const { kind } = data;
  const total = impacts.reduce((sum, impact) => sum + data.open[impact], 0);
  const site = data.websites.length === 1 ? data.websites[0]! : null;
  const byCategory = [...Map.groupBy(data.issues, (issue) => issue.category)];
  return (
    <article className="report surface" style={data.brand.color ? ({ "--brand": data.brand.color } as React.CSSProperties) : undefined}>
      <header className="report-head">
        <div className="report-brand">
          {/* eslint-disable-next-line @next/next/no-img-element -- uploaded logo */}
          {logo && <img src={logo} alt="" />}
          <span>{data.brand.name}</span>
        </div>
        <h1>{title}</h1>
        <p>
          {reportKinds[kind].name}, {day(data.from)} to {day(data.to)}
        </p>
      </header>

      {kind !== "comparison" && (
        <section>
          <h2>{kind === "executive" ? "Where things stand" : "Summary"}</h2>
          <div className="health">
            <ScoreRing value={data.score} />
            <Trend points={data.trend.map(({ at, score }) => ({ at, value: score }))} label="Health score" max={100} height={150} />
          </div>
          <p className="report-lead">
            {data.score === null
              ? "No page has been scanned yet, so there is no score."
              : `${site ? site.name : "These websites"} ${site ? "scores" : "score"} ${data.score} out of 100, which Beacon rates ${scoreLabel(data.score).toLowerCase()}. ${total ? `${plural(total, "issue")} ${total === 1 ? "is" : "are"} open${data.open.CRITICAL ? `, ${data.open.CRITICAL} of them critical` : ""}.` : "No automated issue is open."}`}{" "}
            {data.added || data.resolved ? `In this period ${data.added} ${data.added === 1 ? "was" : "were"} found and ${data.resolved} resolved.` : ""}
          </p>
          <div className="stats">
            {impacts.map((impact) => <Stat key={impact} label={impactNames[impact]} value={data.open[impact]} sev={impact} />)}
          </div>
          <div className="stats">
            <Stat label="Found" value={data.added} />
            <Stat label="Resolved" value={data.resolved} />
            <Stat label="Came back" value={data.reopened} />
            <Stat label="Average time to fix" value={data.averageDaysToFix === null ? "–" : data.averageDaysToFix + " d"} />
          </div>
        </section>
      )}

      {(kind === "comparison" || data.websites.length > 1) && (
        <section>
          <h2>Websites</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead><tr><th scope="col">Website</th><th scope="col">Score</th><th scope="col">Target</th><th scope="col">Open issues</th><th scope="col">Resolved</th><th scope="col">Pages</th></tr></thead>
              <tbody>
                {data.websites.toSorted((a, b) => (b.score ?? -1) - (a.score ?? -1)).map((row) => (
                  <tr key={row.id}>
                    <td><b>{row.name}</b><small>{[row.name !== row.host && row.host, row.client].filter(Boolean).join(" · ")}</small></td>
                    <td><Score value={row.score} /></td>
                    <td className="mono">{row.target ?? "–"}</td>
                    <td><SevCounts counts={row.open} /></td>
                    <td className="mono">{row.resolved}</td>
                    <td className="mono">{row.pages}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {(kind === "executive" || kind === "comparison" || kind === "technical") && data.priorities.length > 0 && (
        <section>
          <h2>Fix these first</h2>
          <ol className="report-list">
            {data.priorities.slice(0, kind === "technical" ? 10 : 5).map((row) => (
              <li key={row.rule}>
                <SevDot impact={row.impact} />
                <span><b>{row.title}</b><small>{impactNames[row.impact]}. {plural(row.pages, "page")}, {plural(row.count, "element")}.</small></span>
                <a href={row.helpUrl} target="_blank" rel="noreferrer">How to fix</a>
              </li>
            ))}
          </ol>
        </section>
      )}

      {kind === "executive" && data.categories.length > 0 && (
        <section>
          <h2>What the issues are about</h2>
          <BarList empty="" rows={data.categories.map((row) => ({ key: row.key, label: row.name, value: row.count }))} />
        </section>
      )}

      {kind === "wcag" && <Wcag data={data} />}

      {kind !== "wcag" && data.issues.length > 0 && (
        <section>
          <h2>{kind === "progress" ? "Changes in this period" : kind === "regression" ? "New and returned issues" : "Every open issue"}</h2>
          {byCategory.map(([category, rows]) => (
            <section key={category} className="report-group">
              <h3>{categories[category] ?? "Other"} <span>{rows.length}</span></h3>
              {rows.map((row) => <Issue key={row.id} row={row} full={kind === "technical"} />)}
            </section>
          ))}
          {data.issues.length === 2000 && <p className="report-note">Only the first 2,000 issues are listed.</p>}
        </section>
      )}
      {["progress", "regression"].includes(kind) && !data.issues.length && <p className="report-lead">Nothing changed in this period.</p>}

      {data.dismissed.length > 0 && kind !== "comparison" && (
        <section>
          <h2>Set aside with a reason</h2>
          <ul className="report-list">
            {data.dismissed.map((row) => (
              <li key={row.id}><SevDot impact={row.impact} /><span><b>{row.title}</b><small>{row.place}. {statusNames[row.status]}: {row.reason}</small></span></li>
            ))}
          </ul>
        </section>
      )}

      <footer className="report-foot">
        <p>
          Tested against {data.standard}: {data.pages.scanned} of {plural(data.pages.total, "page")} scanned
          {data.scans.total > 0 && `, ${plural(data.scans.total, "scan")} in this period with ${data.scans.successRate}% completed`}.
        </p>
        <p>The health score is Beacon’s own measure. Automated rules can’t find every barrier, so a high score doesn’t prove conformance.</p>
        <p>
          Made on {day(data.createdAt)}{data.brand.custom ? "" : " with Beacon"}.
          {data.brand.website && <> <a href={data.brand.website}>{data.brand.website.replace(/^https?:\/\//, "")}</a></>}
        </p>
      </footer>
    </article>
  );
}

function Issue({ row, full }: { row: Row; full: boolean }) {
  return (
    <div className="report-issue">
      <SevDot impact={row.impact} />
      <div className="min-w-0">
        <b>{row.title}</b>
        <small>
          {[impactNames[row.impact], row.place, row.viewport !== "desktop" && row.viewport && viewports[row.viewport as keyof typeof viewports]?.name, plural(row.count, "element"), row.criteria.length && "WCAG " + row.criteria.join(", "), statusNames[row.status]].filter(Boolean).join(" · ")}
        </small>
        {full && (
          <>
            <p>{row.description}. <a href={row.helpUrl} target="_blank" rel="noreferrer">How to fix it</a></p>
            {row.selector && <p className="mono break-all">{row.selector}</p>}
            {row.html && <pre className="well"><code>{row.html}</code></pre>}
          </>
        )}
      </div>
    </div>
  );
}

function Wcag({ data }: { data: ReportData }) {
  const { assessment } = data;
  const outcome = (row: ReportData["criteria"][number]): { text: string; sev?: Impact | "OK" } =>
    row.manual === "FAIL" || (row.automated && !row.manual) ? { text: "Fails", sev: "CRITICAL" }
      : row.automated ? { text: "Conflict: passed by hand, open automated issue", sev: "SERIOUS" }
        : row.manual ? { text: verdicts[row.manual], sev: row.manual === "PASS" ? "OK" : undefined }
          : { text: "Not checked by hand" };
  return (
    <>
      {assessment ? (
        <section>
          <h2>Manual assessment</h2>
          <dl className="kv">
            <dt>Title</dt><dd>{assessment.title}</dd>
            <dt>Auditor</dt><dd>{assessment.auditor}</dd>
            <dt>Scope</dt><dd className="whitespace-pre-line">{assessment.scope}</dd>
            {assessment.setup && <><dt>Tested with</dt><dd>{assessment.setup}</dd></>}
            <dt>Sign-off</dt><dd>{assessment.signedOffAt ? `${assessment.signedOffBy}, ${day(assessment.signedOffAt)}` : "Not signed off"}</dd>
          </dl>
          {assessment.summary && <p className="report-lead whitespace-pre-line">{assessment.summary}</p>}
          <table className="data-table">
            <thead><tr><th scope="col">Check</th><th scope="col">Result</th></tr></thead>
            <tbody>
              {assessment.checks.map((check) => (
                <tr key={check.group + check.title}><td><b>{check.title}</b><small>{[check.group, check.notes, check.files && plural(check.files, "file")].filter(Boolean).join(" · ")}</small></td><td>{check.result ? verdicts[check.result] : "Not checked"}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      ) : (
        <p className="report-lead">No manual assessment has been recorded, so most criteria can’t be confirmed.</p>
      )}
      <section>
        <h2>By criterion</h2>
        <table className="data-table">
          <thead><tr><th scope="col">Criterion</th><th scope="col">Level</th><th scope="col">Open automated issues</th><th scope="col">Result</th></tr></thead>
          <tbody>
            {data.criteria.map((row) => {
              const { text, sev } = outcome(row);
              return (
                <tr key={row.id}>
                  <td><b>{row.id} {row.name}</b>{row.notes && <small>{row.notes}</small>}</td>
                  <td>{row.level}</td>
                  <td className="mono">{row.automated || "–"}</td>
                  <td><span className="flex items-center gap-2">{sev && <SevDot impact={sev} />}{text}</span></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </>
  );
}
