import Link from "next/link";
import { Mail, Trash2 } from "lucide-react";
import { reportKinds } from "@beacon/db";
import { deleteReportSchedule } from "@/app/actions/report";
import { getWebsiteOptions } from "@/app/dal/options";
import { getReports } from "@/app/dal/reports";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Empty, PageHead, Panel, RowArrow } from "@/components/kit";
import { ActionButton } from "@/components/kit/form";
import { NewReport, NewSchedule } from "@/components/workspace/report-forms";
import { getWorkspace } from "@/lib/workspace";

export const metadata = { title: "Reports" };

export default async function ReportsPage() {
  const [{ reports, schedules }, websites, workspace] = await Promise.all([getReports(), getWebsiteOptions(), getWorkspace()]);
  const kinds = Object.entries(reportKinds).map(([value, { name, detail }]) => ({ value, label: name, detail }));
  const mail = !!(process.env.RESEND_API_KEY && process.env.BEACON_EMAIL_FROM);
  return (
    <div className="ws-page">
      <PageHead title="Reports" detail="A snapshot for the people who don’t open Beacon. Its numbers never change after you make it.">
        {websites.length > 0 && <NewReport kinds={kinds} websites={websites} restricted={workspace.restricted} />}
      </PageHead>
      {reports.length ? (
        <div className="surface">
          <ul className="list">
            {reports.map((report) => (
              <li key={report.id}>
                <Link href={"/reports/" + report.id} className="site-link">
                  <span className="grow"><b>{report.title}</b><small>{report.kindName} · {report.createdBy}</small></span>
                  {report.shared && <span className="tag">Shared</span>}
                  <span className="text-[13.5px] text-ink-3"><ScanTime date={report.createdAt} /></span>
                  <RowArrow />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <Empty title="No reports yet">{websites.length ? "Make one for a manager, an auditor or a client." : "Add a website and scan it first."}</Empty>
      )}
      {websites.length > 0 && (
        <Panel
          title="Scheduled reports"
          detail={mail ? "Emailed at 08:00 UTC, weekly on Monday or monthly on the 1st, with a link that works for 90 days." : "Email isn’t set up on this Beacon. Set RESEND_API_KEY and BEACON_EMAIL_FROM first, or nothing will arrive."}
          action={<NewSchedule kinds={kinds} websites={websites} restricted={workspace.restricted} />}
          flush
        >
          {schedules.length ? (
            <ul className="list">
              {schedules.map((schedule) => (
                <li key={schedule.id}>
                  <Mail size={16} className="text-ink-4" aria-hidden />
                  <span className="grow"><b>{schedule.kindName}, {schedule.website}</b><small>{schedule.frequency === "MONTHLY" ? "Monthly" : "Weekly"} to {schedule.emails.join(", ")}</small></span>
                  <span className="text-[13.5px] text-ink-3">Next {schedule.nextAt.toISOString().slice(0, 10)}</span>
                  <ActionButton icon permission="report" label="Remove schedule" action={deleteReportSchedule.bind(null, schedule.id)} done="Schedule removed" confirm={{ title: "Stop this report?", detail: "Nobody gets it by email any more. Reports already sent stay.", submit: "Stop report" }}><Trash2 /></ActionButton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel-empty">None yet.</p>
          )}
        </Panel>
      )}
    </div>
  );
}
