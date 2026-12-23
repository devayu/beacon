import { getWebsite } from "@/app/dal/websites";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { Empty, Panel, plural } from "@/components/kit";
import { PagesView, RestorePage } from "@/components/workspace/pages-view";
import { workspacePage } from "@/lib/workspace-page";

export const metadata = { title: "Routes" };

export default async function RoutesPage({ params }: { params: Promise<{ id: string }> }) {
  const site = await getWebsite((await params).id);
  return (
    <>
      <Panel
        title="Routes"
        detail={`${plural(site.pages.length, "page")}, ${site.pages.filter((page) => page.scannedAt).length} scanned. Group them by business area, or let one page stand for many.`}
        action={!site.archivedAt && <RegisterRouteForm website={{ id: site.id, url: site.url }} />}
      />
      {site.pages.length ? (
        <PagesView websiteId={site.id} pages={site.pages.map(workspacePage)} />
      ) : (
        <Empty title="No pages yet">Add pages from the sitemap, by address, or by pasting a list.</Empty>
      )}
      {site.archivedPages.length > 0 && (
        <Panel title="Archived pages" detail="Their history is kept. They aren’t scanned." flush>
          <ul className="list">
            {site.archivedPages.map((page) => (
              <li key={page.id}>
                <span className="grow">
                  <b>{page.name}</b>
                  <small>{page.url}</small>
                </span>
                <RestorePage websiteId={site.id} id={page.id} />
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </>
  );
}
