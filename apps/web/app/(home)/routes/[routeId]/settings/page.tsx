import { getRouteById } from "@/app/dal/routes/get-routes";
import { routeMetadata } from "@/lib/route-metadata";
import { notFound } from "next/navigation";
import CronSelector from "@/components/cron-selector";

export default async function SettingsPage(props: {
  params: Promise<{ routeId: string }>;
}) {
  const routeInfo = await getRouteById((await props.params).routeId);

  if (!routeInfo) notFound();

  return (
    <div className="ws-page">
      <header className="ws-heading">
        <div>
          <h1>Schedule</h1>
          <p>
            Explore a frequency here. Scans currently run only when you select
            Rescan.
          </p>
        </div>
      </header>
      <div className="surface p-5">
        <CronSelector
          defaultValue={routeMetadata(routeInfo.metadata).frequency}
        />
      </div>
    </div>
  );
}
