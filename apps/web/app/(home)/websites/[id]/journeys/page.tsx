import Link from "next/link";
import { Plus } from "lucide-react";
import { getJourneys } from "@/app/dal/journeys";
import { getWebsite } from "@/app/dal/websites";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Empty, Panel, plural, RowArrow, Score } from "@/components/kit";
import { Can } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { describeCron } from "@/lib/cron";

export const metadata = { title: "Journeys" };

export default async function JourneysPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await getWebsite(id);
  const journeys = await getJourneys(id);
  const add = (
    <Can permission="edit">
      <Button asChild variant="secondary">
        <Link href={`/websites/${id}/journeys/new`}><Plus /> New journey</Link>
      </Button>
    </Can>
  );
  return (
    <>
      <Panel title="Journeys" detail="Walk through a flow, like search or checkout, and scan every state on the way: open menus, dialogs, form errors." action={add} />
      {journeys.length ? (
        <div className="surface">
          <ul className="list">
            {journeys.map((journey) => {
              const running = journey.last && ["PENDING", "SCANNING"].includes(journey.last.status);
              return (
                <li key={journey.id}>
                  <Link href={`/websites/${id}/journeys/${journey.id}`} className="site-link">
                    {running ? <span className="spinner" aria-hidden /> : <i className="sev-dot" aria-hidden data-sev={!journey.last ? "" : journey.last.status === "COMPLETED" ? "OK" : "CRITICAL"} />}
                    <span className="grow">
                      <b>{journey.name}</b>
                      <small>
                        {[
                          plural(journey.steps, "step"), plural(journey.scans, "scan"), journey.environment?.name, journey.profile?.name,
                          journey.frequency && describeCron(journey.frequency),
                        ].filter(Boolean).join(" · ")}
                      </small>
                    </span>
                    <span className="text-[13.5px] text-ink-3">
                      {running ? "Running…" : !journey.last ? "Not run yet" : journey.last.status === "COMPLETED" ? <ScanTime date={journey.last.createdAt} /> : "Stopped"}
                    </span>
                    {journey.last && !running && <Score value={journey.last.score} />}
                    <RowArrow />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <Empty title="No journeys yet">Build one step by step, or paste a recording from Chrome or Playwright.</Empty>
      )}
    </>
  );
}
