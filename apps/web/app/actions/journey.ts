"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { importSteps, isViewport, stepsSchema } from "@beacon/core";
import { nextScanTime, prisma } from "@beacon/db";
import { cronFrom } from "@/lib/schedule-form";
import { registerRouteSchema } from "@/lib/zod-schemas";
import { allowed, audit, denied, findWebsite, refreshed, unavailable, type Workspace } from "@/lib/workspace";

const needsPlan = { error: "Journeys need the Pro plan. Upgrade in Billing." };
const details = z.object({
  name: z.string().trim().min(1, "Enter a name, like Checkout.").max(80, "Use at most 80 characters for the name."),
  startUrl: registerRouteSchema.shape.url,
});

const find = (workspace: Workspace, id: string) =>
  prisma.journey.findFirst({ where: { id, project: workspace.projectWhere }, include: { project: { select: { host: true } } } });

export async function saveJourney(projectId: string, id: string | null, form: FormData): Promise<{ error: string | null }> {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  if (!workspace.limits.journeys) return needsPlan;
  const website = await findWebsite(workspace, projectId);
  const existing = id ? await find(workspace, id) : null;
  if (!website || (id && existing?.projectId !== projectId)) return unavailable;
  const parsed = details.safeParse({ name: form.get("name"), startUrl: form.get("startUrl") });
  if (!parsed.success) return { error: parsed.error.issues[0]!.message };
  let raw: unknown;
  try {
    raw = JSON.parse(String(form.get("steps")));
  } catch {
    raw = [];
  }
  const steps = stepsSchema.safeParse(raw);
  if (!steps.success) {
    const issue = steps.error.issues[0]!;
    return { error: typeof issue.path[0] === "number" ? `Step ${issue.path[0] + 1}: ${issue.message}` : issue.message };
  }
  if (!steps.data.some((step) => step.action === "scan")) return { error: "Add at least one “Scan this state” step." };
  const viewport = form.get("viewport");
  const environmentId = String(form.get("environmentId") || "") || null;
  const profileId = String(form.get("profileId") || "") || null;
  const environment = environmentId
    ? await prisma.environment.findFirst({ where: { id: environmentId, projectId }, include: { profiles: { select: { id: true } } } })
    : null;
  if (environmentId && !environment) return unavailable;
  if (profileId && !environment?.profiles.some((profile) => profile.id === profileId))
    return { error: "Choose a test profile from the same environment." };
  // Without an environment nothing says other hosts are fine to open.
  const startHost = new URL(parsed.data.startUrl).host;
  if (startHost !== (environment ? new URL(environment.baseUrl).host : website.host))
    return { error: `Start on ${environment ? new URL(environment.baseUrl).host : website.host}.` };
  let frequency: string | null = null;
  if (form.get("scheduled") === "on") {
    const cron = cronFrom(form);
    if (typeof cron !== "string") return cron;
    frequency = cron;
  }
  const data = {
    ...parsed.data, steps: steps.data, environmentId, profileId, frequency,
    viewport: isViewport(viewport) ? viewport : "desktop",
    nextRunAt: frequency ? nextScanTime(frequency) : null,
  };
  const journey = existing
    ? await prisma.journey.update({
        where: { id: existing.id },
        data: {
          ...data,
          ...(JSON.stringify(existing.steps) === JSON.stringify(steps.data) ? {} : { version: { increment: 1 } }),
        },
      })
    : await prisma.journey.create({ data: { projectId, ...data } });
  await audit(workspace, existing ? "Changed journey" : "Added journey", `${journey.name} on ${website.host}`, projectId);
  refreshed();
  redirect(`/websites/${projectId}/journeys/${journey.id}`);
}

/** Reads a recording as text. Nothing in it is ever run. */
export async function readRecording(source: string) {
  if (!(await allowed("edit"))) return denied;
  return importSteps(String(source));
}

export async function runJourney(id: string) {
  const workspace = await allowed("scan");
  if (!workspace) return denied;
  if (!workspace.limits.journeys) return needsPlan;
  const journey = await find(workspace, id);
  if (!journey) return unavailable;
  const started = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM journey WHERE id = ${id} FOR UPDATE`;
    const running = await tx.journeyRun.count({
      where: { journeyId: id, status: { in: ["PENDING", "SCANNING"] }, updatedAt: { gt: new Date(Date.now() - 15 * 60_000) } },
    });
    if (running) return null;
    return tx.journeyRun.create({ data: { journeyId: id, version: journey.version, steps: journey.steps! } });
  });
  return started ? refreshed() : { error: "This journey is already running." };
}

/** Opens the new run too, even from an older run's address. */
export async function watchJourney(websiteId: string, id: string) {
  const result = await runJourney(id);
  if (result.error) return result;
  redirect(`/websites/${encodeURIComponent(websiteId)}/journeys/${encodeURIComponent(id)}`);
}

export async function deleteJourney(id: string) {
  const workspace = await allowed("edit");
  if (!workspace) return denied;
  const journey = await find(workspace, id);
  if (!journey) return unavailable;
  await prisma.$transaction(async (tx) => {
    const captures = await tx.journeyCheckpoint.findMany({
      where: { run: { journeyId: id } },
      select: { screenshotUrl: true, thumbnailUrl: true },
    });
    const urls = captures.flatMap((c) => [c.screenshotUrl, c.thumbnailUrl]).filter((url): url is string => !!url);
    if (urls.length) await tx.pendingCaptureDeletion.createMany({ data: urls.map((url) => ({ url })), skipDuplicates: true });
    await tx.journey.delete({ where: { id } });
    await audit(workspace, "Deleted journey", `${journey.name} on ${journey.project.host}`, journey.projectId, tx);
  });
  refreshed();
  redirect(`/websites/${journey.projectId}/journeys`);
}
