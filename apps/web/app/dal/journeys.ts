import "server-only";
import { notFound } from "next/navigation";
import { z } from "zod";
import { stepsSchema, type Impact } from "@beacon/core";
import { prisma, type Prisma } from "@beacon/db";
import { captureSrc } from "@/lib/capture-src";
import { capturesWhere } from "@/lib/capture-access";
import { getWorkspace } from "@/lib/workspace";

const finding = z.object({
  ruleId: z.string(), impact: z.enum(["CRITICAL", "SERIOUS", "MODERATE", "MINOR"]), help: z.string(), description: z.string(), helpUrl: z.string(),
  count: z.number(), nodes: z.array(z.object({ html: z.string() }).loose()).catch([]),
});
const entry = z.object({ id: z.string(), state: z.enum(["ok", "skipped", "failed"]), ms: z.number().optional(), url: z.string().optional().nullable(), error: z.string().optional().nullable() });

const box = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() });
const readLog = (log: unknown) => z.array(entry).safeParse(log).data ?? [];
const isRunning = (status: string) => status === "PENDING" || status === "SCANNING";
const frames = {
  orderBy: [{ position: "asc" }, { before: "desc" }],
  select: { id: true, position: true, before: true, width: true, height: true, box: true },
} satisfies Prisma.JourneyRun$framesArgs;
const readFrames = (rows: Prisma.JourneyFrameGetPayload<typeof frames>[]) =>
  rows.map((row) => ({ ...row, box: box.safeParse(row.box).data }));

/** What changes while a run is going, for following it live. */
export async function getRunProgress(id: string) {
  const access = await capturesWhere();
  if (!access?.project) return null;
  const run = await prisma.journeyRun.findFirst({
    where: { id, journey: { project: access.project } },
    select: { status: true, log: true, frames },
  });
  return run && { running: isRunning(run.status), log: readLog(run.log), frames: readFrames(run.frames) };
}
export type RunProgress = NonNullable<Awaited<ReturnType<typeof getRunProgress>>>;

export async function getFrame(id: string) {
  const access = await capturesWhere();
  if (!access?.project) return null;
  return prisma.journeyFrame.findFirst({ where: { id, run: { journey: { project: access.project } } }, select: { image: true } });
}

export async function getJourneys(websiteId: string) {
  const { projectWhere } = await getWorkspace();
  const rows = await prisma.journey.findMany({
    where: { projectId: websiteId, project: projectWhere },
    orderBy: { createdAt: "asc" },
    include: {
      environment: { select: { name: true } },
      profile: { select: { name: true } },
      runs: { orderBy: { createdAt: "desc" }, take: 1, select: { id: true, status: true, score: true, createdAt: true, error: true } },
    },
  });
  return rows.map(({ runs, steps, ...journey }) => {
    const list = stepsSchema.safeParse(steps).data ?? [];
    return { ...journey, last: runs[0], steps: list.length, scans: list.filter((step) => step.action === "scan").length };
  });
}

export async function getJourney(websiteId: string, id: string, runId?: string) {
  const { projectWhere } = await getWorkspace();
  const journey = await prisma.journey.findFirst({
    where: { id, projectId: websiteId, project: projectWhere },
    include: {
      environment: { select: { name: true } },
      profile: { select: { name: true } },
      runs: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, status: true, score: true, createdAt: true, error: true, version: true, trigger: true } },
    },
  });
  if (!journey) notFound();
  const chosen = runId ?? journey.runs[0]?.id;
  const run = chosen ? await prisma.journeyRun.findFirst({ where: { id: chosen, journeyId: id }, include: { checkpoints: { orderBy: { position: "asc" } }, frames } }) : null;
  if (runId && !run) notFound();
  const log = new Map(readLog(run?.log).map((item) => [item.id, item]));
  return {
    ...journey,
    steps: stepsSchema.safeParse(journey.steps).data ?? [],
    run: run && {
      id: run.id, running: isRunning(run.status), frames: readFrames(run.frames), status: run.status, error: run.error, score: run.score, createdAt: run.createdAt, version: run.version,
      steps: (stepsSchema.safeParse(run.steps).data ?? []).map((step) => {
        const checkpoint = run.checkpoints.find((item) => item.stepId === step.id);
        return {
          step,
          log: log.get(step.id),
          checkpoint: checkpoint && {
            id: checkpoint.id, score: checkpoint.score, url: checkpoint.url,
            screenshot: captureSrc(checkpoint, "screenshotUrl"),
            thumbnail: captureSrc(checkpoint, "thumbnailUrl"),
            findings: z.array(finding).safeParse(checkpoint.findings).data ?? [],
          },
        };
      }),
    },
  };
}
export type JourneyDetail = Awaited<ReturnType<typeof getJourney>>;
export type StepFinding = z.infer<typeof finding> & { impact: Impact };
