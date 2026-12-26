import { Queue } from "bullmq";
import { activeScanWhere, endedStatuses, nextScanTime, prisma, queueScans, scanPlanSelect } from "@beacon/db";
import { logger } from "@beacon/logger";
import { getRedisConnection } from "@beacon/redis";
import { removeCaptures } from "./remove-captures";
import { removeExpiredGuests } from "./remove-guests";
import { deliverPending } from "./deliver";
import { removeOldScans, sendAlerts, sendScheduledReports } from "./digests";
import { settleFinished } from "./settle";
import { failMissedReadings } from "../screen-reader/checks";
import { config } from "../config";
import type { ScanJobData } from "../types/job";

async function scheduleDue(now: Date) {
  const due = await prisma.route.findMany({
    where: {
      nextScanAt: { lte: now },
      status: "ACTIVE",
      OR: [{ projectId: null }, { project: { monitoringPaused: false, archivedAt: null } }],
    },
    orderBy: { nextScanAt: "asc" },
    take: 100,
    select: { ...scanPlanSelect, projectId: true, userId: true, nextScanAt: true, metadata: true },
  });
  for (const page of due) {
    const { id, projectId, userId, nextScanAt, metadata } = page;
    const { frequency } = metadata as { frequency: string };
    // Advance from now so a worker restart catches up once. A competing
    // worker or a changed setting invalidates the original due time.
    await prisma.$transaction(async (tx) => {
      if (projectId) {
        const enabled = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM project WHERE id = ${projectId}
          AND NOT "monitoringPaused" AND "archivedAt" IS NULL FOR SHARE`;
        if (!enabled.length) return;
      }
      const claimed = await tx.route.updateMany({
        where: { id, nextScanAt, status: "ACTIVE" },
        data: { nextScanAt: nextScanTime(frequency, now) },
      });
      if (!claimed.count) return;
      const active = await tx.scanJob.findFirst({
        where: {
          routeId: id,
          ...activeScanWhere(now),
        },
        select: { id: true },
      });
      if (!active) await queueScans(tx, [page], { userId, trigger: "SCHEDULE" });
    });
  }
  const journeys = await prisma.journey.findMany({
    where: { nextRunAt: { lte: now }, project: { monitoringPaused: false, archivedAt: null } },
    take: 50,
    select: { id: true, version: true, steps: true, frequency: true, nextRunAt: true },
  });
  for (const { id, version, steps, frequency, nextRunAt } of journeys) {
    const claimed = await prisma.journey.updateMany({
      where: { id, nextRunAt },
      data: { nextRunAt: frequency ? nextScanTime(frequency, now) : null },
    });
    if (claimed.count && frequency)
      await prisma.journeyRun.create({ data: { journeyId: id, version, steps: steps!, trigger: "SCHEDULE" } });
  }
}

// Import and monitoring jobs are saved in the same transaction as their
// pages. Use the same BullMQ id on retry if Redis accepted a batch before
// the worker could mark it as dispatched.
async function dispatch(queue: Queue<ScanJobData>) {
  const jobs = await prisma.scanJob.findMany({
    where: {
      dispatchPending: true,
      paused: false,
      status: { notIn: endedStatuses },
    },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: {
      id: true,
      revision: true,
      route: { select: { url: true, user: { select: { isAnonymous: true } } } },
    },
  });
  if (!jobs.length) return;
  await queue.addBulk(
    jobs.map(({ id, revision, route }) => ({
      name: "scan-page",
      data: { url: route.url, jobDbId: id, revision },
      opts: {
        jobId: revision ? `${id}-${revision}` : id,
        // BullMQ takes jobs without a priority first, so account scans never
        // wait behind free ones.
        ...(route.user.isAnonymous ? { priority: 10 } : {}),
        attempts: 3,
        backoff: { type: "exponential", delay: 3000 },
        removeOnComplete: 100,
        removeOnFail: 100,
      },
    })),
  );
  await prisma.scanJob.updateMany({
    where: { OR: jobs.map(({ id, revision }) => ({ id, revision })) },
    data: { dispatchPending: false },
  });
}

// Journeys and sign-in checks share the browsers, so they share the queue.
async function dispatchOthers(queue: Queue<ScanJobData>) {
  const [runs, profiles] = await Promise.all([
    prisma.journeyRun.findMany({ where: { dispatchPending: true, status: "PENDING" }, orderBy: { createdAt: "asc" }, take: 20, select: { id: true } }),
    prisma.authProfile.findMany({ where: { checkPending: true }, take: 20, select: { id: true, revision: true } }),
  ]);
  const keep = { removeOnComplete: 100, removeOnFail: 100 };
  for (const { id } of runs) {
    await queue.add("run-journey", { url: "", jobDbId: id }, { ...keep, jobId: `journey-${id}` });
    await prisma.journeyRun.updateMany({ where: { id }, data: { dispatchPending: false } });
  }
  for (const { id, revision } of profiles) {
    const claimed = await prisma.authProfile.updateMany({
      where: { id, revision, checkPending: true },
      data: { checkPending: false, status: "CHECKING" },
    });
    if (claimed.count) await queue.add("check-profile", { url: "", jobDbId: id }, { ...keep, jobId: `profile-${id}-${Date.now()}` });
  }
}

/** Work whose worker disappeared would otherwise say it's running forever. */
async function failStalled() {
  const before = new Date(Date.now() - 20 * 60_000);
  await prisma.journeyRun.updateMany({
    where: { status: "SCANNING", updatedAt: { lt: before } },
    data: { status: "FAILED", error: "The journey stopped before it finished.", completedAt: new Date() },
  });
  await failMissedReadings();
}

export function startMonitor() {
  const queue = new Queue<ScanJobData>(config.redis.queueId, {
    connection: getRedisConnection(),
  });
  let stopped = false;
  const running = new Map<string, Promise<void>>();
  // Slow work gets its own lane, so scans keep starting on time.
  const inBackground = (name: string, work: () => Promise<unknown>) => {
    if (running.has(name)) return;
    running.set(
      name,
      work()
        .then(() => undefined, (error) => logger.error(`Could not ${name}`, error))
        .finally(() => running.delete(name)),
    );
  };
  let timer: NodeJS.Timeout;
  let nextExpirySweep = 0;
  async function tick() {
    try {
      await dispatch(queue);
      await dispatchOthers(queue);
      await scheduleDue(new Date());
      inBackground("record finished scans", settleFinished);
      inBackground("send messages", deliverPending);
      inBackground("send alerts", sendAlerts);
      inBackground("send reports", sendScheduledReports);
      if (Date.now() >= nextExpirySweep) {
        await prisma.pageDiscovery.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        });
        await removeExpiredGuests();
        await prisma.voiceClip.deleteMany({
          where: { usedAt: { lte: new Date(Date.now() - 30 * 86_400_000) } },
        });
        await failStalled();
        inBackground("remove old scans", removeOldScans);
        nextExpirySweep = Date.now() + 60_000;
      }
      inBackground("remove old captures", removeCaptures);
    } catch (error) {
      logger.error("Could not process page schedules", error);
    } finally {
      if (!stopped)
        timer = setTimeout(() => {
          ticking = tick();
        }, 3000);
    }
  }
  let ticking = tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await ticking;
    await Promise.all(running.values());
    await queue.close();
  };
}
