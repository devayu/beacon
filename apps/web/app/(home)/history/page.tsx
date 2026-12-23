import type { ScanQuery } from "@/app/dal/history";
import { PageHead } from "@/components/kit";
import { ScansView } from "@/components/workspace/scans-view";

export const metadata = { title: "Scan history" };

export default async function HistoryPage({ searchParams }: { searchParams: Promise<ScanQuery> }) {
  return (
    <div className="ws-page">
      <PageHead title="Scan history" detail="Every scan attempt, newest first." />
      <ScansView query={await searchParams} />
    </div>
  );
}
