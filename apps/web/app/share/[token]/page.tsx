import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSharedReport } from "@/app/dal/reports";
import { ReportDocument } from "@/components/report/document";
import { PrintButton } from "@/components/report/print-button";
import { ThemeToggle } from "@/components/theme-toggle";
import "../../(home)/kit.css";
import "../../(home)/workspace.css";

type Props = { params: Promise<{ token: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const report = await getSharedReport((await params).token);
  // The address is the only key, so it must not leave this page.
  return { title: report?.title ?? "Report unavailable", robots: { index: false, follow: false }, referrer: "no-referrer" };
}

export default async function SharedReport({ params }: Props) {
  const { token } = await params;
  const report = await getSharedReport(token);
  if (!report) notFound();
  return (
    <main className="share-page">
      <div className="share-bar"><ThemeToggle /><PrintButton /></div>
      <ReportDocument title={report.title} data={report.data} logo={report.data.brand.logoId && `/share/${token}/logo`} />
    </main>
  );
}
