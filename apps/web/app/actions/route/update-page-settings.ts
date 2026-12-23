"use server";

import { isViewport } from "@beacon/core";
import { nextScanTime, prisma } from "@beacon/db";
import { cronFrom } from "@/lib/schedule-form";
import { pageDetailsSchema } from "@/lib/zod-schemas";
import { allowed, denied, refreshed } from "@/lib/workspace";

export async function updatePageSettings(id: string, form: FormData) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const parsed = pageDetailsSchema.safeParse({
    id,
    name: form.get("name"),
    type: form.get("type") === "none" ? "" : form.get("type"),
    group: form.get("group"),
    pattern: form.get("pattern"),
    status: form.get("status"),
  });
  if (!parsed.success)
    return { error: parsed.error.issues[0]?.message ?? "Check the page details." };
  const frequency = cronFrom(form);
  if (typeof frequency !== "string") return frequency;

  const route = await prisma.route.findFirst({
    where: { id, project: workspace.projectWhere },
    select: { id: true, metadata: true, projectId: true, nextScanAt: true, profileId: true, baselineScanId: true },
  });
  if (!route) return { error: "This page is no longer available." };

  const { name, type, group, pattern, status } = parsed.data;
  const monitor = form.has("monitor") && status === "ACTIVE";
  const { limits, organization } = workspace;
  if (monitor && !route.nextScanAt && limits.scheduled !== null) {
    const used = await prisma.route.count({
      where: { project: { organizationId: organization.id }, nextScanAt: { not: null } },
    });
    if (used >= limits.scheduled)
      return { error: `The ${limits.name} plan monitors ${limits.scheduled} ${limits.scheduled === 1 ? "page" : "pages"}. Upgrade in Billing to monitor more.` };
  }
  const chosen = form.get("profile");
  const profile =
    typeof chosen === "string" && chosen !== "none"
      ? await prisma.authProfile.findFirst({
          where: { id: chosen, environment: { projectId: route.projectId! } },
          select: { id: true },
        })
      : null;
  if (typeof chosen === "string" && chosen !== "none" && !profile)
    return { error: "This test profile was removed. Choose another." };
  const previous = route.metadata;
  await prisma.route.update({
    where: { id: route.id },
    data: {
      nextScanAt: monitor ? nextScanTime(frequency) : null,
      group: group || null,
      pattern: pattern || null,
      status,
      highPriority: form.has("highPriority"),
      viewports: form.getAll("viewports").filter(isViewport),
      profileId: chosen === null ? undefined : (profile?.id ?? null),
      metadata: {
        ...(previous && typeof previous === "object" && !Array.isArray(previous) ? previous : {}),
        name,
        type,
        frequency,
      },
    },
  });
  return refreshed();
}

/** Compare later CI runs with this scan instead of the latest one. */
export async function setBaseline(routeId: string, scanId: string | null) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const route = await prisma.route.findFirst({
    where: {
      id: routeId,
      project: workspace.projectWhere,
      ...(scanId ? { ScanJob: { some: { id: scanId, status: "COMPLETED" } } } : {}),
    },
    select: { id: true },
  });
  if (!route) return { error: "This scan is no longer available." };
  await prisma.route.update({ where: { id: routeId }, data: { baselineScanId: scanId } });
  return refreshed();
}
