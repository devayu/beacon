import { ReportLabel } from "@/components/screen-transition";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ArrowUpRight, ScanLine } from "lucide-react";
import { SevDot } from "@/components/lens";
import { impactCounts, impactNames } from "@/lib/issues";
import { workspacePage } from "@/lib/workspace-page";
import { ManageActions } from "@/components/workspace/manage-actions";
import {
  getRegisteredRoutes,
  type WorkspaceRoute,
} from "@/app/dal/routes/get-routes";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { ProjectCardList } from "@/components/workspace/page-card";
import { ProjectIcon } from "@/components/workspace/project-icon";
import { groupByProject, projectIconProps, projectUrl } from "@/lib/url";
import { ProjectCards } from "@/components/workspace/project-index";

export const metadata = { title: "Projects" };

function ProjectControls({
  site,
  pages,
}: {
  site: string;
  pages: WorkspaceRoute[];
}) {
  const first = pages[0]!;
  return (
    <div className="flex items-center gap-1">
      <RegisterRouteForm projectPage={{ id: first.id, url: first.url }} />
      {first.projectId && (
        <ManageActions
          target={{
            kind: "project",
            id: first.projectId,
            name: site,
            count: pages.length,
            paused: first.monitoringPaused,
          }}
        />
      )}
    </div>
  );
}

export default async function ProjectsHome({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  const { project } = await searchParams;
  const routes = await getRegisteredRoutes();
  const projects = groupByProject(routes);
  const active = projects.find(([site]) => site === project);
  if (active) {
    const [site, pages] = active;
    return (
      <div className="ws-page">
        <Link href="/routes" className="quiet-link w-fit">
          <ArrowLeft size={15} /> All projects
        </Link>
        <header className="ws-heading">
          <div className="min-w-0">
            <h1 className="flex items-center gap-3">
              <ProjectIcon {...projectIconProps(pages)} size={28} />
              <ReportLabel site={site}>{site}</ReportLabel>
            </h1>
            <p>
              {pages.filter((page) => page.scannedAt).length} of {pages.length}{" "}
              {pages.length === 1 ? "page" : "pages"} scanned
              {pages[0]!.monitoringPaused && " · Monitoring paused"}
            </p>
          </div>
          <ProjectControls site={site} pages={pages} />
        </header>
        <ProjectCards key={site} site={site} />
      </div>
    );
  }
  const scanned = routes.filter((r) => r.scannedAt).length;

  if (!routes.length)
    return (
      <div className="ws-page">
        <section className="first-page surface canvas-texture">
          <div className="first-page-art surface-raised" aria-hidden="true">
            <ScanLine size={32} />
          </div>
          <h1>Start your first project</h1>
          <p>
            Enter your site URL to find pages in its sitemap. Choose which pages
            to scan and monitor together.
          </p>
          <RegisterRouteForm />
          <Link href="/#demo" className="quiet-link">
            Explore the sample report <ArrowUpRight />
          </Link>
        </section>
      </div>
    );

  const totals = impactCounts(routes.flatMap((route) => route.issues));
  return (
    <div className="ws-page">
      <header className="ws-heading">
        <div>
          <h1>Projects</h1>
          <p>
            {scanned} of {routes.length}{" "}
            {routes.length === 1 ? "page" : "pages"} scanned
          </p>
        </div>
        <RegisterRouteForm />
      </header>
      <section className="totals" aria-label="Open findings by severity">
        {totals.map(({ impact, count }) => (
          <Link
            key={impact}
            className="total surface"
            href={"/issues?impact=" + impact}
          >
            <span className="flex items-center gap-2 text-ink-2">
              <SevDot impact={impact} />
              {impactNames[impact]}
              <ArrowUpRight
                size={15}
                className="ms-auto text-ink-3"
                aria-hidden
              />
            </span>
            <b>{count}</b>
          </Link>
        ))}
      </section>
      {projects.map(([site, pages]) => (
        <section key={site} aria-label={site} className="project">
          <header className="project-heading">
            <h2>
              <Link href={projectUrl(site)}>
                <ProjectIcon {...projectIconProps(pages)} />
                <ReportLabel site={site}>{site}</ReportLabel>
              </Link>
              <span>
                {pages.length} {pages.length === 1 ? "page" : "pages"}
              </span>
              {pages[0]!.monitoringPaused && <span>Monitoring paused</span>}
            </h2>
            <ProjectControls site={site} pages={pages} />
          </header>
          <ProjectCardList pages={pages.slice(0, 3).map(workspacePage)} />
          {pages.length > 3 && (
            <Link href={projectUrl(site)} className="quiet-link mt-3 w-fit">
              View all {pages.length} pages <ArrowRight size={15} aria-hidden />
            </Link>
          )}
        </section>
      ))}
    </div>
  );
}
