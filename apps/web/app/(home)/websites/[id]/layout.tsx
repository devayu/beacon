import { ArrowUpRight } from "lucide-react";
import { getWebsite } from "@/app/dal/websites";
import { Crumbs } from "@/components/kit";
import { ProjectIcon } from "@/components/workspace/project-icon";
import { SiteNav } from "@/components/workspace/site-nav";
import { ScanWebsiteButton } from "@/components/workspace/scan-website";

export default async function WebsiteLayout({ params, children }: { params: Promise<{ id: string }>; children: React.ReactNode }) {
  const { id } = await params;
  const site = await getWebsite(id);
  // An unnamed website already shows its address as the title.
  const status = [site.title !== site.host && site.host, site.archivedAt ? "Archived" : site.monitoringPaused && "Monitoring paused"].filter(Boolean).join(" · ");
  return (
    <div className="site">
      <header className="site-head">
        <div className="min-w-0">
          <Crumbs items={[{ label: "Websites", href: "/websites" }]} />
          <div className="site-title">
            <ProjectIcon url={site.url} favicon={site.pages.find((page) => page.favicon)?.favicon} size={30} />
            <h1 className="truncate">{site.title}</h1>
            <a href={site.url} target="_blank" rel="noreferrer" className="icon-action" aria-label={"Open " + site.host} title={"Open " + site.host}>
              <ArrowUpRight />
            </a>
          </div>
          {status && <p>{status}</p>}
        </div>
        {!site.archivedAt && site.pages.length > 0 && (
          <ScanWebsiteButton id={id} main busy={site.pages.every((page) => page.activeScanId)} pages={site.pages.filter((page) => page.status === "ACTIVE").length} />
        )}
      </header>
      <SiteNav id={id} />
      <div className="site-body">{children}</div>
    </div>
  );
}
