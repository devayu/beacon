import { redirect } from "next/navigation";
import { getWebsites } from "@/app/dal/websites";
import { projectUrl } from "@/lib/url";

/** Older links and bookmarks pointed here. */
export default async function RoutesPage({ searchParams }: { searchParams: Promise<{ project?: string }> }) {
  const { project } = await searchParams;
  const site = project ? (await getWebsites()).find((item) => item.host === project) : undefined;
  redirect(site ? projectUrl(site.id) : "/websites");
}
