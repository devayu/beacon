import Link from "next/link";
import { ArrowUpRight, ScanLine } from "lucide-react";
import { getAnalytics } from "@/app/dal/analytics";
import { getScans } from "@/app/dal/history";
import { getAttention } from "@/app/dal/attention";
import { getWebsites, sum } from "@/app/dal/websites";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { MoreLink, PageHead, Panel, plural, Score, SevCounts } from "@/components/kit";
import { AttentionList } from "@/components/workspace/attention-list";
import { HealthPanel } from "@/components/workspace/health";
import { ProjectIcon } from "@/components/workspace/project-icon";
import { ScanRows } from "@/components/workspace/scan-rows";

export const metadata = { title: "Overview" };

export default async function OverviewPage() {
  const all = await getWebsites();
  const websites = all.filter((site) => !site.archivedAt);
  if (!websites.length)
    return (
      <div className="ws-page">
        <section className="first-page surface canvas-texture">
          <div className="first-page-art surface-raised" aria-hidden="true">
            <ScanLine size={32} />
          </div>
          <h1>Add your first website</h1>
          <p>
            Enter its address to find pages in the sitemap. Choose which pages to scan and monitor
            together.
          </p>
          <RegisterRouteForm />
          <Link href="/#demo" className="quiet-link">
            Explore the sample report <ArrowUpRight />
          </Link>
        </section>
      </div>
    );
  const [data, { scans }, attention] = await Promise.all([
    getAnalytics(undefined, 30),
    getScans({}),
    getAttention(),
  ]);
  return (
    <div className="ws-page">
      <PageHead
        title="Overview"
        detail={plural(websites.length, "website")}
      >
        <RegisterRouteForm />
      </PageHead>
      <HealthPanel data={data} title="Accessibility health" issues="/issues" analytics="/analytics" />
      {attention.length > 0 && (
        <Panel title="Needs attention" flush>
          <AttentionList items={attention} />
        </Panel>
      )}
        <Panel title="Websites" flush action={<MoreLink href="/websites">All websites</MoreLink>}>
          <ul className="list">
            {websites
              .toSorted((a, b) => sum(b.issues) - sum(a.issues))
              .slice(0, 5)
              .map((site) => (
                <li key={site.id}>
                  <Link href={"/websites/" + site.id} className="site-link">
                    <ProjectIcon url={site.url} favicon={site.favicon} size={20} />
                    <span className="grow">
                      <b>{site.name}</b>
                      <small>{plural(site.pages, "page")}</small>
                    </span>
                    <SevCounts counts={site.issues} scanned={!!site.scanned} />
                    <Score value={site.score} />
                  </Link>
                </li>
              ))}
          </ul>
        </Panel>
        <Panel title="Latest scans" flush action={<MoreLink href="/history">Scan history</MoreLink>}>
          {scans.length ? (
            <ScanRows scans={scans.slice(0, 4)} showWebsite />
          ) : (
            <p className="panel-empty">No scans yet. Open a website and scan a page.</p>
          )}
        </Panel>
    </div>
  );
}
