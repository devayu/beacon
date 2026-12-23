import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { z } from "zod";
import { categories, criteriaFromTags, criterion, isViewport, openStatuses, viewports, type Category } from "@beacon/core";
import { getIssue } from "@/app/dal/issues";
import { getMembers } from "@/app/dal/websites";
import { ScanTime } from "@/components/dashboard/scan-time";
import { MoreLink, PageHead, Panel, RowArrow, StatusTag } from "@/components/kit";
import { SevDot, SevTag } from "@/components/lens";
import { IssueElements } from "@/components/workspace/issue-elements";
import { CommentForm, IssuePanel, VerifyFix } from "@/components/workspace/issue-panel";
import { captureSrc } from "@/lib/capture-src";
import { fixes } from "@/lib/fixes";

const node = z.object({
  html: z.string(),
  target: z.array(z.unknown()).optional(),
  failureSummary: z.string().optional(),
  checkData: z.record(z.string(), z.unknown()).optional().catch(undefined),
  state: z.string().optional().catch(undefined),
  colorScheme: z.string().optional().catch(undefined),
  box: z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number(), pw: z.number(), ph: z.number() }).optional().catch(undefined),
});

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: (await getIssue((await params).id)).help };
}

export default async function IssuePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [issue, members] = await Promise.all([getIssue(id), getMembers()]);
  const site = issue.project.name || issue.project.host;
  const criteria = criteriaFromTags(issue.tags);
  const nodes = (issue.seen?.nodes ?? []).slice(0, 200).flatMap((item) => {
    const parsed = node.safeParse(item).data;
    return parsed
      ? [{
          html: parsed.html, summary: parsed.failureSummary, data: parsed.checkData, state: parsed.state, colorScheme: parsed.colorScheme, box: parsed.box,
          selector: parsed.target?.flat().filter((part) => typeof part === "string").join(" ") ?? "",
        }]
      : [];
  });
  const elements = nodes.length ? nodes : issue.html ? [{ html: issue.html, selector: issue.selector ?? "" }] : [];
  const scan = issue.seen?.scanJob;
  const open = openStatuses.includes(issue.status);
  const advice = fixes.get(issue.ruleId);
  const evidence = scan ? `/routes/${scan.routeId}?run=${scan.id}&issue=${issue.seen!.id}` : issue.journey ? `/websites/${issue.project.id}/journeys/${issue.journey.id}` : null;
  return (
    <div className="ws-page">
      <PageHead
        crumbs={[{ label: "All issues", href: "/issues" }, { label: site, href: `/websites/${issue.project.id}/issues` }]}
        title={issue.help}
        detail={issue.description}
      >
        <VerifyFix issueId={issue.id} routeId={issue.routeId} journeyId={issue.journeyId} open={open} />
      </PageHead>
      <div className="flex flex-wrap items-center gap-3">
        <SevTag impact={issue.impact} />
        <StatusTag status={issue.status} />
        <span className="tag">{categories[issue.category as Category] ?? "Other"}</span>
        <span className="mono text-ink-3">{issue.ruleId}</span>
      </div>
      {issue.reason && (
        <p className="note">
          <b>Reason:</b> {issue.reason}
        </p>
      )}
      <div className="grid-main">
        <div className="stack">
          <Panel title="Evidence" detail={scan ? <>From the scan <ScanTime date={scan.createdAt} /></> : undefined} action={evidence && <MoreLink href={evidence}>{issue.journey ? "Open journey" : "Open in report"}</MoreLink>}>
            <IssueElements elements={elements} total={issue.count} src={scan ? captureSrc(scan, "screenshotUrl") : null} impact={issue.impact} />
            {!elements.length && <p className="panel-empty">The element’s markup is no longer stored. Scan the page again to see it.</p>}
          </Panel>
          <Panel title="How to fix it" action={<a href={issue.helpUrl} target="_blank" rel="noreferrer" className="quiet-link flex-none">Rule docs <ArrowUpRight aria-hidden /></a>}>
            <p className="text-ink-2">{advice ?? `${issue.help}. The rule’s documentation has examples for this pattern.`}</p>
          </Panel>
          {issue.related.length > 0 && (
            <Panel title="Same rule elsewhere" detail="Often one shared component. Fixing it there clears these too." flush action={<MoreLink href={`/issues?rule=${issue.ruleId}`}>All of them</MoreLink>}>
              <ul className="list">
                {issue.related.map((row) => (
                  <li key={row.id}>
                    <Link href={"/issues/" + row.id} className="site-link">
                      <SevDot impact={row.impact} />
                      <span className="grow">
                        <b>{row.place}</b>
                        <small>{row.project.name || row.project.host}</small>
                      </span>
                      <small>
                        {row.count} {row.count === 1 ? "element" : "elements"}
                      </small>
                      <RowArrow />
                    </Link>
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          <Panel title="Activity">
            <ol className="timeline">
              {issue.events.map((event) => (
                <li key={event.id} data-kind={event.kind}>
                  <p>
                    <b>{event.actor}</b> <ScanTime date={event.createdAt} />
                  </p>
                  <p className="whitespace-pre-wrap break-words">{event.body}</p>
                </li>
              ))}
            </ol>
            <CommentForm issueId={issue.id} />
          </Panel>
        </div>
        <div className="stack">
          <Panel title="Triage">
            <IssuePanel
              issue={{
                id: issue.id, status: issue.status, priority: issue.priority, assigneeId: issue.assigneeId,
                dueAt: issue.dueAt?.toISOString().slice(0, 10) ?? "", labels: issue.labels,
                tickets: issue.tickets.map(({ id, key, url, error, closed, integration }) => ({ id, key, url, error, closed, integration })),
              }}
              trackers={issue.trackers}
              members={members.map(({ user }) => ({ value: user.id, label: user.name || user.email }))}
            />
          </Panel>
          <Panel title="Details">
            <dl className="kv">
              <dt>Website</dt>
              <dd>
                <Link href={"/websites/" + issue.project.id} className="hover:underline">{site}</Link>
              </dd>
              <dt>{issue.journey ? "Journey" : "Page"}</dt>
              <dd>{issue.place}</dd>
              <dt>Elements</dt>
              <dd>{issue.count}</dd>
              <dt>Screen size</dt>
              <dd>{isViewport(issue.viewport) ? viewports[issue.viewport].name : issue.viewport}</dd>
              {issue.environment && (
                <>
                  <dt>Environment</dt>
                  <dd>{[issue.environment, issue.profile].filter(Boolean).join(", ")}</dd>
                </>
              )}
              <dt>WCAG</dt>
              <dd>
                {criteria.length
                  ? criteria.map((id) => (
                      <Link key={id} href={"/issues?criterion=" + id} className="block hover:underline">
                        {id} {criterion(id)?.name} <span className="text-ink-4">({criterion(id)?.level})</span>
                      </Link>
                    ))
                  : "Best practice"}
              </dd>
              <dt>First seen</dt>
              <dd><ScanTime date={issue.firstSeenAt} /></dd>
              <dt>Last seen</dt>
              <dd><ScanTime date={issue.lastSeenAt} /></dd>
              {issue.reopenCount > 0 && (
                <>
                  <dt>Came back</dt>
                  <dd>{issue.reopenCount} {issue.reopenCount === 1 ? "time" : "times"}</dd>
                </>
              )}
            </dl>
          </Panel>
        </div>
      </div>
    </div>
  );
}
