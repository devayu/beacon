import { getReport } from "@/app/dal/reports";
import { reportCsv } from "@/lib/report-csv";
import { getWorkspace } from "@/lib/workspace";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const format = new URL(request.url).searchParams.get("format") === "json" ? "json" : "csv";
  const { limits } = await getWorkspace();
  if (!limits.exports.includes(format)) return new Response(`The ${limits.name} plan doesn’t include ${format.toUpperCase()} export.`, { status: 403 });
  const report = await getReport((await params).id);
  const body = format === "json" ? JSON.stringify(report.data, null, 2) : "\ufeff" + reportCsv(report.data);
  const name = report.title.replace(/[^\w-]+/g, "-").toLowerCase().slice(0, 80) || "report";
  return new Response(body, {
    headers: {
      "Content-Type": format === "json" ? "application/json; charset=utf-8" : "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.${format}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
