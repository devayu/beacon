import type { IssueQuery } from "@/app/dal/issues";
import { getWebsite } from "@/app/dal/websites";
import { IssuesView } from "@/components/workspace/issues-view";

export const metadata = { title: "Issues" };

export default async function WebsiteIssues({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<IssueQuery> }) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  await getWebsite(id);
  return <IssuesView query={query} websiteId={id} />;
}
