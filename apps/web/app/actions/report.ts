"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { newToken, scopes, seal, vaultReady } from "@beacon/core/build/vault";
import { buildReport, isReportKind, nextScanTime, prisma, reportKinds, type Prisma } from "@beacon/db";
import { lines } from "@/lib/form";
import { allowed, audit, denied, findWebsite, refreshed, unavailable, type Workspace } from "@/lib/workspace";

const reportWhere = async (workspace: Workspace, id: string) =>
  prisma.report.findFirst({
    where: {
      id, organizationId: workspace.organization.id,
      ...(workspace.restricted ? { project: workspace.projectWhere } : {}),
    },
  });

/** A website id, or null for all of them. */
async function subject(workspace: Workspace, form: FormData) {
  const id = String(form.get("website") ?? "all");
  if (id === "all") return workspace.restricted ? { error: "Choose a website." } : { website: null };
  const website = await findWebsite(workspace, id);
  return website ? { website } : unavailable;
}

export async function createReport(form: FormData) {
  const workspace = await allowed("report");
  if (!workspace) return denied;
  const kind = form.get("kind");
  if (!isReportKind(kind)) return { error: "Choose a report." };
  const found = await subject(workspace, form);
  if ("error" in found) return found;
  const { website } = found;
  if (kind === "wcag" && !website) return { error: "Choose one website for a WCAG assessment." };
  if (kind === "comparison" && website) return { error: "A comparison covers every website." };
  const to = new Date();
  let from = new Date(to.getTime() - 30 * 86_400_000);
  let end = to;
  const days = form.get("range");
  if (days === "custom") {
    const range = z.object({ from: z.iso.date(), to: z.iso.date() }).safeParse({ from: form.get("from"), to: form.get("to") });
    if (!range.success) return { error: "Choose both dates." };
    from = new Date(range.data.from + "T00:00:00Z");
    end = new Date(Math.min(to.getTime(), Date.parse(range.data.to + "T23:59:59Z")));
    if (from >= end) return { error: "The start must be before the end." };
  } else if (["7", "30", "90", "365"].includes(String(days))) from = new Date(to.getTime() - Number(days) * 86_400_000);
  const data = await buildReport({ organizationId: workspace.organization.id, projectId: website?.id, kind, from, to: end });
  const title = String(form.get("title") ?? "").trim().slice(0, 120) || `${reportKinds[kind].name} for ${website ? website.name || website.host : data.brand.name}`;
  const { id } = await prisma.report.create({
    data: {
      organizationId: workspace.organization.id, projectId: website?.id, kind, title, from, to: end,
      data: data as unknown as Prisma.InputJsonObject, createdBy: workspace.user.name || workspace.user.email,
    },
  });
  await audit(workspace, "Created report", title, website?.id);
  refreshed();
  redirect("/reports/" + id);
}

export async function shareReport(id: string, form: FormData) {
  const workspace = await allowed("report");
  if (!workspace) return denied;
  const report = await reportWhere(workspace, id);
  if (!report) return unavailable;
  const days = Number(form.get("days"));
  if (![7, 30, 90, 365].includes(days)) return { error: "Choose how long the link works." };
  if (!vaultReady()) return { error: "Beacon can’t make links yet. Set BEACON_VAULT_KEY on this server." };
  const { token, hash } = newToken("rp_");
  await prisma.report.update({
    where: { id },
    data: { shareHash: hash, shareToken: seal(token, scopes.share(id)), shareExpiresAt: new Date(Date.now() + days * 86_400_000) },
  });
  await audit(workspace, "Shared report", report.title, report.projectId);
  return refreshed();
}

export async function stopSharing(id: string) {
  const workspace = await allowed("report");
  if (!workspace) return denied;
  const report = await reportWhere(workspace, id);
  if (!report) return unavailable;
  await prisma.report.update({ where: { id }, data: { shareHash: null, shareToken: null, shareExpiresAt: null } });
  await audit(workspace, "Stopped sharing report", report.title, report.projectId);
  return refreshed();
}

export async function deleteReport(id: string) {
  const workspace = await allowed("report");
  if (!workspace) return denied;
  const report = await reportWhere(workspace, id);
  if (!report) return unavailable;
  await prisma.report.delete({ where: { id } });
  await audit(workspace, "Deleted report", report.title, report.projectId);
  refreshed();
  redirect("/reports");
}

export async function scheduleReport(form: FormData) {
  const workspace = await allowed("report");
  if (!workspace) return denied;
  const kind = form.get("kind");
  if (!isReportKind(kind)) return { error: "Choose a report." };
  const found = await subject(workspace, form);
  if ("error" in found) return found;
  if (kind === "wcag" && !found.website) return { error: "Choose one website for a WCAG assessment." };
  const emails = z.array(z.email()).min(1).max(20).safeParse(lines(form.get("emails"), /[\s,;]+/));
  if (!emails.success) return { error: "Enter one or more valid email addresses." };
  const monthly = form.get("frequency") === "MONTHLY";
  await prisma.reportSchedule.create({
    data: {
      organizationId: workspace.organization.id, projectId: found.website?.id, kind, emails: emails.data,
      frequency: monthly ? "MONTHLY" : "WEEKLY", nextAt: nextScanTime(monthly ? "0 8 1 * *" : "0 8 * * 1"),
      createdBy: workspace.user.name || workspace.user.email,
    },
  });
  await audit(workspace, "Scheduled report", reportKinds[kind].name, found.website?.id);
  return refreshed();
}

export async function deleteReportSchedule(id: string) {
  const workspace = await allowed("report");
  if (!workspace) return denied;
  const { count } = await prisma.reportSchedule.deleteMany({
    where: {
      id, organizationId: workspace.organization.id,
      ...(workspace.restricted ? { projectId: { in: await visibleIds(workspace) } } : {}),
    },
  });
  if (!count) return unavailable;
  await audit(workspace, "Removed report schedule", "Email report");
  return refreshed();
}
const visibleIds = async (workspace: Workspace) =>
  (await prisma.project.findMany({ where: workspace.projectWhere, select: { id: true } })).map(({ id }) => id);
