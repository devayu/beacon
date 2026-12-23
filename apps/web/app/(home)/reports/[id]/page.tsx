import { Download, Trash2 } from "lucide-react";
import { deleteReport } from "@/app/actions/report";
import { getReport } from "@/app/dal/reports";
import { Crumbs } from "@/components/kit";
import { ActionButton } from "@/components/kit/form";
import { ReportDocument } from "@/components/report/document";
import { PrintButton } from "@/components/report/print-button";
import { ShareReport } from "@/components/workspace/report-forms";
import { Button } from "@/components/ui/button";
import { getWorkspace } from "@/lib/workspace";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: (await getReport((await params).id)).title };
}

export default async function ReportPage({ params }: { params: Promise<{ id: string }> }) {
  const [report, { limits }] = await Promise.all([getReport((await params).id), getWorkspace()]);
  const logo = report.data.brand.logoId;
  return (
    <div className="ws-page">
      <div className="report-tools flex flex-wrap items-center gap-2">
        <div className="me-auto"><Crumbs items={[{ label: "Reports", href: "/reports" }, { label: report.title }]} /></div>
        <ShareReport id={report.id} link={report.link} shared={report.shared} expires={report.shareExpiresAt?.toISOString().slice(0, 10) ?? null} />
        {(["csv", "json"] as const).filter((format) => limits.exports.includes(format)).map((format) => (
          <Button key={format} asChild variant="secondary"><a href={`/api/reports/${report.id}?format=${format}`} download><Download /> {format.toUpperCase()}</a></Button>
        ))}
        {limits.exports.includes("pdf") && <PrintButton />}
        <ActionButton icon permission="report" label="Delete report" action={deleteReport.bind(null, report.id)} confirm={{ title: "Delete this report?", detail: "Its shared link stops working too.", submit: "Delete report" }}><Trash2 /></ActionButton>
      </div>
      <ReportDocument title={report.title} data={report.data} logo={logo && "/api/files/" + logo} />
    </div>
  );
}
