import { getRegisteredRoutes } from "@/app/dal/routes/get-routes";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { PageCard } from "@/components/workspace/page-card";
import { SevDot } from "@/components/lens";
import { impactNames, impacts } from "@/lib/issues";

export const metadata = { title: "Pages" };
export default async function PagesHome() {
  const routes = await getRegisteredRoutes();
  const totals = impacts.map((impact) => ({
    impact,
    count: routes.reduce(
      (n, r) => n + r.issues.filter((i) => i.impact === impact).length,
      0,
    ),
  }));
  const scanned = routes.filter((r) => r.scannedAt).length;

  if (!routes.length)
    return (
      <div className="ws-page">
        <section className="first-page surface canvas-texture">
          <div className="first-page-art" aria-hidden="true">
            <span className="lens-pin" data-sev="CRITICAL" style={{ left: "30%", top: "34%" }}>1</span>
            <span className="lens-pin" data-sev="SERIOUS" style={{ left: "68%", top: "52%", ["--i" as string]: 1 }}>2</span>
            <span className="lens-pin" data-sev="MINOR" style={{ left: "46%", top: "74%", ["--i" as string]: 2 }}>3</span>
          </div>
          <h1>Add the first page to check</h1>
          <p>
            Paste a URL. Beacon captures it in Chromium, runs the axe-core rules and pins
            every barrier to the element that causes it.
          </p>
          <RegisterRouteForm />
        </section>
      </div>
    );

  return (
    <div className="ws-page">
      <header className="ws-heading">
        <div>
          <h1>Pages</h1>
          <p>
            {scanned} of {routes.length} scanned · latest capture of each page
          </p>
        </div>
        <RegisterRouteForm />
      </header>
      <section className="totals" aria-label="Open findings by severity">
        {totals.map((t) => (
          <div key={t.impact} className="total surface" data-sev={t.impact}>
            <span className="flex items-center gap-2 text-ink-2">
              <SevDot impact={t.impact} />
              {impactNames[t.impact]}
            </span>
            <b>{t.count}</b>
          </div>
        ))}
      </section>
      <section className="page-grid" aria-label="Pages">
        {routes.map((r, i) => (
          <PageCard key={r.id} route={r} index={i} />
        ))}
      </section>
    </div>
  );
}
