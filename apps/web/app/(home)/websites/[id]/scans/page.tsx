import { getCiRuns, type ScanQuery } from "@/app/dal/history";
import { getWebsite } from "@/app/dal/websites";
import { Panel } from "@/components/kit";
import { CiRuns } from "@/components/workspace/ci-runs";
import { ScansView } from "@/components/workspace/scans-view";

export const metadata = { title: "Scans" };

export default async function ScansPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<ScanQuery> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  await getWebsite(id);
  const runs = await getCiRuns(id, query.run);
  return (
    <>
      {runs.length > 0 && (
        <Panel title={query.run ? "CI run" : "CI runs"} detail="A run passes when it adds nothing your quality gate forbids." flush>
          <CiRuns runs={query.run ? runs : runs.slice(0, 5)} websiteId={id} open={!!query.run} />
        </Panel>
      )}
      <ScansView query={query} websiteId={id} />
    </>
  );
}
