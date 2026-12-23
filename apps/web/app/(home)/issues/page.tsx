import type { IssueQuery } from "@/app/dal/issues";
import { PageHead } from "@/components/kit";
import { IssuesView } from "@/components/workspace/issues-view";

export const metadata = { title: "All issues" };

export default async function IssuesPage({ searchParams }: { searchParams: Promise<IssueQuery> }) {
  return (
    <div className="ws-page">
      <PageHead title="All issues" detail="One backlog for every website. An issue closes when a scan proves it’s fixed." />
      <IssuesView query={await searchParams} />
    </div>
  );
}
