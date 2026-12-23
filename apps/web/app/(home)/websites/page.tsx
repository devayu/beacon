import Link from "next/link";
import { ScanLine } from "lucide-react";
import { getWebsites, type Website } from "@/app/dal/websites";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Empty, PageHead, plural, Score, SevCounts } from "@/components/kit";
import { ManageActions } from "@/components/workspace/manage-actions";
import { ProjectIcon } from "@/components/workspace/project-icon";

export const metadata = { title: "Websites" };

function WebsiteCard({ site }: { site: Website }) {
  return (
    <li className="web-card surface">
      <Link href={"/websites/" + site.id} className="web-card-link">
        <span className="web-card-name">
          <ProjectIcon url={site.url} favicon={site.favicon} size={24} />
          <span className="min-w-0">
            <b className="truncate">{site.name}</b>
            <small className="truncate">{site.host}</small>
          </span>
        </span>
        <span className="web-card-score">
          <b>{site.score ?? "–"}</b>
          <span>{site.score === null ? "Not scored yet" : <Score value={site.score} label />}</span>
          {site.targetScore !== null && <small>Target {site.targetScore}</small>}
        </span>
        <SevCounts counts={site.issues} scanned={!!site.scanned} />
      </Link>
      <footer>
        <span>
          {plural(site.pages, "page")}
          {site.monitoringPaused ? " · Monitoring paused" : site.monitored ? ` · ${site.monitored} monitored` : ""}
        </span>
        <span className="ms-auto">{site.scanning ? "Scanning…" : site.scannedAt && <ScanTime date={site.scannedAt} />}</span>
        <ManageActions target={{ kind: "website", id: site.id, name: site.name, count: site.pages, paused: site.monitoringPaused }} />
      </footer>
    </li>
  );
}

export default async function WebsitesPage({ searchParams }: { searchParams: Promise<{ archived?: string }> }) {
  const all = await getWebsites();
  const archived = (await searchParams).archived === "1";
  const shown = all.filter((site) => !!site.archivedAt === archived);
  const hidden = all.length - shown.length;
  const clients = [...Map.groupBy(shown, (site) => site.client ?? "")].sort(([a], [b]) => (a ? (b ? a.localeCompare(b) : -1) : 1));
  const grouped = clients.some(([client]) => client);
  return (
    <div className="ws-page">
      <PageHead
        title={archived ? "Archived websites" : "Websites"}
        detail={archived ? "Kept for their history. They aren’t scanned." : "Health and open issues for each site you look after."}
      >
        {!archived && <RegisterRouteForm />}
      </PageHead>
      {shown.length ? (
        clients.map(([client, sites]) => (
          <section key={client} aria-label={client || (grouped ? "No client" : "Websites")} className="stack">
            {grouped && <h2 className="group-title">{client || "No client"}</h2>}
            <ul className="web-grid">
              {sites.map((site) => (
                <WebsiteCard key={site.id} site={site} />
              ))}
            </ul>
          </section>
        ))
      ) : (
        <Empty title={archived ? "Nothing archived" : "No websites yet"} action={archived ? undefined : <ScanLine className="text-ink-4" aria-hidden />}>
          {archived ? "Archive a website from its settings to keep its history without scanning it." : "Add a website to find its pages and scan them."}
        </Empty>
      )}
      {(archived || hidden > 0) && (
        <Link href={archived ? "/websites" : "/websites?archived=1"} className="quiet-link w-fit">
          {archived ? "Back to websites" : `${hidden} archived`}
        </Link>
      )}
    </div>
  );
}
