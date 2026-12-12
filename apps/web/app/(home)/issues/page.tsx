import { getRegisteredRoutes } from "@/app/dal/routes/get-routes";
import { latestIssues } from "@/lib/issues";
import { IssueList } from "@/components/dashboard/issue-list";

export const metadata = { title: "Issues" };
export default async function IssuesPage({
  searchParams,
}: {
  searchParams: Promise<{ rule?: string; impact?: string }>;
}) {
  const { rule, impact } = await searchParams;
  const issues = latestIssues(await getRegisteredRoutes());
  return (
    <div className="ws-page">
      <header className="ws-heading">
        <div>
          <h1>Issues</h1>
          <p>Open findings from the latest scan of every page, most severe first</p>
        </div>
      </header>
      <IssueList
        issues={issues}
        rule={rule}
        impact={impact}
        key={JSON.stringify([rule, impact])}
      />
    </div>
  );
}
