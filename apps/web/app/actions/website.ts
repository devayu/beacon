"use server";

import { resolveTxt } from "node:dns/promises";
import { z } from "zod";
import { gateSchema, isStandard, isViewport, viewports } from "@beacon/core";
import { nextScanTime, prisma } from "@beacon/db";
import { newToken } from "@beacon/core/build/vault";
import { requestSite } from "@/lib/check-page";
import { lines, optionalNumber } from "@/lib/form";
import { routeMetadata } from "@/lib/route-metadata";
import { cronFrom } from "@/lib/schedule-form";
import { lockWorkspace, overLimit } from "@/lib/page-limit";
import { allowed, audit, denied, findWebsite, refreshed, unavailable } from "@/lib/workspace";

export async function updateWebsite(id: string, form: FormData) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  if (!website) return unavailable;
  const parsed = z
    .object({ name: z.string().trim().max(80), client: z.string().trim().max(80) })
    .safeParse({ name: form.get("name"), client: form.get("client") ?? "" });
  if (!parsed.success) return { error: "Use at most 80 characters." };
  const target = optionalNumber(form.get("targetScore"), 1, 100);
  if (target instanceof Error) return { error: "Enter a target from 1 to 100, or leave it empty." };
  await prisma.project.update({
    where: { id },
    data: { name: parsed.data.name || null, client: parsed.data.client || null, targetScore: target },
  });
  await audit(workspace, "Changed website details", website.host, id);
  return refreshed();
}

/** What a scan looks at and which rules it applies. */
export async function updateScanRules(id: string, form: FormData) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  if (!website) return unavailable;
  const standard = form.get("standard");
  const sizes = Object.keys(viewports).filter((size) => form.getAll("viewports").includes(size)).filter(isViewport);
  if (!isStandard(standard)) return { error: "Choose a standard." };
  if (!sizes.length) return { error: "Choose at least one screen size." };
  const disabledRules = lines(form.get("disabledRules"));
  const wrong = disabledRules.find((rule) => !/^[a-z][a-z0-9-]*$/.test(rule));
  if (wrong) return { error: `“${wrong}” isn’t a rule name. Use names like color-contrast.` };
  const excludePaths = lines(form.get("excludePaths"));
  if (excludePaths.some((path) => !path.startsWith("/"))) return { error: "Start excluded paths with a slash, like /admin/*." };
  const excludeSelectors = lines(form.get("excludeSelectors"));
  if (excludeSelectors.some((selector) => selector.length > 300)) return { error: "One of the selectors is too long." };
  await prisma.project.update({
    where: { id },
    data: {
      standard, viewports: sizes, disabledRules, excludePaths, excludeSelectors, scanStates: form.has("scanStates"),
    },
  });
  await audit(workspace, "Changed scan rules", website.host, id);
  return refreshed();
}

export async function updateGate(id: string, form: FormData) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  if (!website) return unavailable;
  const number = (key: string) => {
    const value = String(form.get(key) ?? "").trim();
    return value === "" ? null : Number(value);
  };
  const gate = gateSchema.safeParse({
    critical: number("critical"), serious: number("serious"), moderate: number("moderate"), minor: number("minor"), minScore: number("minScore"),
  });
  if (!gate.success) return { error: "Use whole numbers, or leave a limit empty to allow any number." };
  await prisma.project.update({ where: { id }, data: { gate: gate.data } });
  await audit(workspace, "Changed the quality gate", website.host, id);
  return refreshed();
}

export async function setArchived(id: string, archived: boolean) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  if (!website) return unavailable;
  await prisma.project.update({ where: { id }, data: { archivedAt: archived ? new Date() : null } });
  await audit(workspace, archived ? "Archived website" : "Restored website", website.host, id);
  return refreshed();
}

/** Looks for the token in DNS first, then in a file on the site. */
export async function verifyDomain(id: string) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  if (!website) return unavailable;
  if (!website.verifyToken) {
    await prisma.project.update({ where: { id }, data: { verifyToken: newToken("beacon-verify-").token } });
    return refreshed();
  }
  const hostname = website.host.replace(/:\d+$/, "");
  const records = await resolveTxt(hostname).catch(() => []);
  let found = records.some((parts) => parts.join("").trim() === website.verifyToken);
  if (!found) {
    const page = await prisma.route.findFirst({ where: { projectId: id }, select: { url: true } });
    const file = await requestSite(
      new URL("/.well-known/beacon.txt", page?.url ?? "https://" + website.host),
      AbortSignal.timeout(8000),
      4096,
    );
    found = !("error" in file) && file.body.trim() === website.verifyToken;
  }
  if (!found) return { error: "Not found yet. DNS changes can take an hour to spread. Check the value and try again." };
  await prisma.project.update({ where: { id }, data: { verifiedAt: new Date() } });
  await audit(workspace, "Verified ownership", website.host, id);
  return refreshed();
}

const bulk = z.discriminatedUnion("change", [
  z.object({ change: z.literal("status"), value: z.enum(["ACTIVE", "PAUSED", "ARCHIVED"]) }),
  z.object({ change: z.literal("priority"), value: z.boolean() }),
  z.object({ change: z.literal("group"), value: z.string().trim().max(60) }),
]);
export async function updatePages(id: string, pages: string[], input: z.infer<typeof bulk>) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  const parsed = bulk.safeParse(input);
  if (!website || !parsed.success || !Array.isArray(pages)) return unavailable;
  const { change, value } = parsed.data;
  const where = { projectId: id, id: { in: pages.filter((page) => typeof page === "string") } };
  const limit = await prisma.$transaction(async (tx) => {
    if (change === "status" && value !== "ARCHIVED") {
      // Archived pages don't count towards the plan until they come back.
      await lockWorkspace(tx, workspace.organization.id);
      const back = await tx.route.count({ where: { ...where, status: "ARCHIVED" } });
      const over = back && (await overLimit(tx, workspace, back));
      if (over) return over;
    }
    await tx.route.updateMany({
      where,
      data:
        change === "status" ? { status: value, ...(value === "ACTIVE" ? {} : { nextScanAt: null }) }
          : change === "priority" ? { highPriority: value }
            : { group: value || null },
    });
    return null;
  });
  return limit ? { error: limit } : refreshed();
}

/** One schedule for the chosen pages, or for every active one. */
export async function scheduleWebsite(id: string, form: FormData) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  if (!website) return unavailable;
  const frequency = cronFrom(form);
  if (typeof frequency !== "string") return frequency;
  const chosen = form.getAll("pages").map(String);
  const routes = await prisma.route.findMany({
    where: { projectId: id, status: "ACTIVE" },
    select: { id: true, metadata: true },
  });
  const on = new Set(chosen);
  const { limits, organization } = workspace;
  if (limits.scheduled !== null) {
    const others = await prisma.route.count({
      where: { project: { organizationId: organization.id }, projectId: { not: id }, nextScanAt: { not: null } },
    });
    if (others + on.size > limits.scheduled)
      return { error: `The ${limits.name} plan monitors ${limits.scheduled} ${limits.scheduled === 1 ? "page" : "pages"}. Upgrade in Billing to monitor more.` };
  }
  const nextScanAt = nextScanTime(frequency);
  await prisma.$transaction(
    routes.map((route) =>
      prisma.route.update({
        where: { id: route.id },
        data: on.has(route.id)
          ? { nextScanAt, metadata: { ...routeMetadata(route.metadata), frequency } }
          : { nextScanAt: null },
      }),
    ),
  );
  await audit(workspace, "Changed the scan schedule", website.host, id);
  return refreshed();
}

const alertSchema = z.object({
  emails: z.array(z.email("One of the recipients isn’t a valid email address.")).max(20, "Add up to 20 recipients."),
  frequency: z.enum(["IMMEDIATE", "DAILY", "WEEKLY"]),
});
export async function updateAlerts(id: string, form: FormData) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const website = await findWebsite(workspace, id);
  if (!website) return unavailable;
  const parsed = alertSchema.safeParse({ emails: lines(form.get("emails"), /[\s,;]+/), frequency: form.get("frequency") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  const scoreDrop = optionalNumber(form.get("scoreDrop"), 1, 100);
  const minScore = optionalNumber(form.get("minScore"), 1, 100);
  if (scoreDrop instanceof Error || minScore instanceof Error) return { error: "Use numbers from 1 to 100, or leave them empty." };
  const data = {
    ...parsed.data, scoreDrop, minScore,
    newCritical: form.has("newCritical"), regressions: form.has("regressions"), scanFailures: form.has("scanFailures"),
  };
  await prisma.alertRule.upsert({ where: { projectId: id }, create: { projectId: id, ...data }, update: data });
  await audit(workspace, "Changed alerts", website.host, id);
  return refreshed();
}
