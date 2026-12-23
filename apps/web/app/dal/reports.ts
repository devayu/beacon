import "server-only";
import { notFound } from "next/navigation";
import { hashToken, open, scopes, vaultReady } from "@beacon/core/build/vault";
import { appUrl, isReportKind, prisma, reportKinds, type ReportData } from "@beacon/db";
import { getWorkspace } from "@/lib/workspace";

export async function getReports() {
  const { organization, restricted, projectWhere } = await getWorkspace();
  const scope = { organizationId: organization.id, ...(restricted ? { project: projectWhere } : {}) };
  const visible = restricted ? (await prisma.project.findMany({ where: projectWhere, select: { id: true } })).map(({ id }) => id) : null;
  const [reports, schedules, projects] = await Promise.all([
    prisma.report.findMany({
      where: scope,
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, kind: true, title: true, from: true, to: true, createdBy: true, createdAt: true, shareHash: true, shareExpiresAt: true },
    }),
    prisma.reportSchedule.findMany({ where: { organizationId: organization.id, ...(visible ? { projectId: { in: visible } } : {}) }, orderBy: { nextAt: "asc" } }),
    prisma.project.findMany({ where: projectWhere, select: { id: true, name: true, host: true } }),
  ]);
  const names = new Map(projects.map((project) => [project.id, project.name || project.host]));
  const kindName = (kind: string) => (isReportKind(kind) ? reportKinds[kind].name : kind);
  return {
    reports: reports.map(({ shareHash, shareExpiresAt, ...report }) => ({ ...report, kindName: kindName(report.kind), shared: !!shareHash && !!shareExpiresAt && shareExpiresAt > new Date() })),
    schedules: schedules.map((schedule) => ({ ...schedule, kindName: kindName(schedule.kind), website: schedule.projectId ? (names.get(schedule.projectId) ?? "A deleted website") : "Every website" })),
  };
}

export async function getReport(id: string) {
  const { organization, restricted, projectWhere } = await getWorkspace();
  const report = await prisma.report.findFirst({ where: { id, organizationId: organization.id, ...(restricted ? { project: projectWhere } : {}) } });
  if (!report) notFound();
  const shared = !!report.shareHash && !!report.shareExpiresAt && report.shareExpiresAt > new Date();
  let link: string | null = null;
  if (shared && report.shareToken && vaultReady())
    try {
      link = `${appUrl()}/share/${open(report.shareToken, scopes.share(id))}`;
    } catch {
      // Sealed with an older key. The link still works, but can't be shown.
    }
  return { ...report, data: report.data as unknown as ReportData, shared, link };
}

/** Anyone with the link, until it expires or is turned off. */
export async function getSharedReport(token: string) {
  if (!/^rp_[\w-]{20,}$/.test(token)) return null;
  const report = await prisma.report.findUnique({ where: { shareHash: hashToken(token) } });
  if (!report?.shareExpiresAt || report.shareExpiresAt < new Date()) return null;
  return { id: report.id, organizationId: report.organizationId, title: report.title, kind: report.kind, data: report.data as unknown as ReportData };
}
