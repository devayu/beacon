import Link from "next/link";
import { Pencil, Play, Trash2 } from "lucide-react";
import { describeStep, impacts, isViewport, viewports } from "@beacon/core";
import { deleteJourney, watchJourney } from "@/app/actions/journey";
import { getJourney, type StepFinding } from "@/app/dal/journeys";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Crumbs, MoreLink, Panel, plural, RowArrow, Score, SevCounts, type Counts } from "@/components/kit";
import { ActionButton, Can } from "@/components/kit/form";
import { SevDot } from "@/components/lens";
import { Markup } from "@/components/markup";
import { JourneyReplay } from "@/components/workspace/journey-replay";
import { Button } from "@/components/ui/button";
import { describeCron } from "@/lib/cron";

export async function generateMetadata({ params }: { params: Promise<{ id: string; journeyId: string }> }) {
  const { id, journeyId } = await params;
  return { title: (await getJourney(id, journeyId)).name };
}

export default async function JourneyPage({ params, searchParams }: { params: Promise<{ id: string; journeyId: string }>; searchParams: Promise<{ run?: string; view?: string }> }) {
  const [{ id, journeyId }, { run: runId, view }] = await Promise.all([params, searchParams]);
  const journey = await getJourney(id, journeyId, runId);
  const base = `/websites/${id}/journeys/${journeyId}`;
  const { run } = journey;
  const history = view === "history";
  return (
    <>
      <Crumbs items={[{ label: "Journeys", href: `/websites/${id}/journeys` }, { label: journey.name }]} />
      <Panel
        title={journey.name}
        detail={[
          plural(journey.steps.length, "step"), isViewport(journey.viewport) && viewports[journey.viewport].name, journey.environment?.name, journey.profile?.name,
          journey.frequency ? describeCron(journey.frequency) : "No schedule",
        ].filter(Boolean).join(" · ")}
        action={
          <span className="flex flex-wrap items-center gap-2">
            <ActionButton permission="scan" action={watchJourney.bind(null, id, journeyId)}>
              <Play /> Run
            </ActionButton>
            <Can permission="edit">
              <Button asChild variant="ghost"><Link href={base + "/edit"}><Pencil /> Edit</Link></Button>
              <ActionButton icon label="Delete journey" action={deleteJourney.bind(null, journeyId)} confirm={{ title: `Delete ${journey.name}?`, detail: "Its runs, captures and issues are deleted. You can’t undo this.", submit: "Delete journey" }}>
                <Trash2 />
              </ActionButton>
            </Can>
          </span>
        }
      >
        <nav aria-label="Journey results" className="tabs">
          <Link href={base} aria-current={!history ? "page" : undefined}>{runId ? "This run" : "Latest"}</Link>
          <Link href={base + "?view=history"} aria-current={history ? "page" : undefined}>History</Link>
        </nav>
      </Panel>
      {history ? (
        <div className="surface">
          {journey.runs.length ? (
            <ul className="list">
              {journey.runs.map((item) => (
                <li key={item.id}>
                  <Link href={`${base}?run=${item.id}`} className="site-link">
                    <i className="sev-dot" aria-hidden data-sev={item.status === "COMPLETED" ? "OK" : ["PENDING", "SCANNING"].includes(item.status) ? "" : "CRITICAL"} />
                    <span className="grow">
                      <b>{item.status === "COMPLETED" ? "Completed" : ["PENDING", "SCANNING"].includes(item.status) ? "Running" : "Stopped"}</b>
                      <small>{item.error ?? `Version ${item.version} · ${item.trigger === "SCHEDULE" ? "Scheduled" : "Started by hand"}`}</small>
                    </span>
                    <Score value={item.score} />
                    <span className="text-[13.5px] text-ink-3"><ScanTime date={item.createdAt} /></span>
                    <RowArrow />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="p-6 text-ink-3">No runs yet.</p>
          )}
        </div>
      ) : !run ? (
        <Panel title="Steps" flush>
          <ol className="list">
            {journey.steps.map((step, index) => (
              <li key={step.id}><span className="mono text-ink-4">{index + 1}</span><span className="grow">{describeStep(step)}</span></li>
            ))}
          </ol>
          <p className="panel-empty">Run the journey to watch Beacon take each step.</p>
        </Panel>
      ) : (
        <Panel
          title={run.running ? "Running…" : run.status === "COMPLETED" ? "Result" : "Stopped early"}
          detail={<>Version {run.version}, <ScanTime date={run.createdAt} /></>}
          action={<Score value={run.score} label />}
          flush
        >
          {run.error && <p className="note mx-5 mb-3">{run.error}</p>}
          <JourneyReplay
            key={run.id}
            id={run.id}
            progress={{ running: run.running, log: run.steps.flatMap(({ log }) => log ?? []), frames: run.frames }}
            steps={run.steps.map(({ step, checkpoint }) => ({
              id: step.id,
              name: describeStep(step),
              action: step.action,
              capture: checkpoint && { full: checkpoint.screenshot ?? checkpoint.thumbnail, thumbnail: checkpoint.thumbnail ?? checkpoint.screenshot, url: checkpoint.url },
              findings: checkpoint && checkpoint.findings.length > 0 && <Findings findings={checkpoint.findings} />,
              score: checkpoint && (
                <>
                  <SevCounts counts={checkpoint.findings.reduce<Counts>((all, { impact }) => ({ ...all, [impact]: (all[impact] ?? 0) + 1 }), {})} empty="Clean" />
                  <Score value={checkpoint.score} />
                </>
              ),
            }))}
          />
          <p className="px-5 pb-5"><MoreLink href={`/websites/${id}/issues?journey=${journeyId}`}>Issues from this journey</MoreLink></p>
        </Panel>
      )}
    </>
  );
}

function Findings({ findings }: { findings: StepFinding[] }) {
  return (
    <details className="more-fields">
      <summary>{plural(findings.length, "finding")}</summary>
      <ul className="mt-3 grid gap-4">
        {findings.toSorted((a, b) => impacts.indexOf(a.impact) - impacts.indexOf(b.impact)).map((finding) => (
          <li key={finding.ruleId} className="grid gap-2">
            <p className="flex items-center gap-2 text-sm">
              <SevDot impact={finding.impact} />
              <a href={finding.helpUrl} target="_blank" rel="noreferrer" className="hover:underline">{finding.help}</a>
              <span className="text-ink-4">{plural(finding.count, "element")}</span>
            </p>
            {finding.nodes[0] && <Markup html={finding.nodes[0].html} />}
          </li>
        ))}
      </ul>
    </details>
  );
}
