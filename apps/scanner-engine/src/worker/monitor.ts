import { Queue } from "bullmq";
import { activeScanWhere, nextScanTime, prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { getRedisConnection } from "@beacon/redis";
import { removeCaptures } from "./remove-captures";
import { removeExpiredGuests } from "./remove-guests";
import { config } from "../config";
import type { ScanJobData } from "../types/job";

async function scheduleDue(now: Date) {
  const due = await prisma.route.findMany({
    where: {
      nextScanAt: { lte: now },
      OR: [{ projectId: null }, { project: { monitoringPaused: false } }],
    },
    orderBy: { nextScanAt: "asc" },
    take: 100,
    select: {
      id: true,
      projectId: true,
      userId: true,
      nextScanAt: true,
      metadata: true,
    },
  });
  for (const { id, projectId, userId, nextScanAt, metadata } of due) {
    const { frequency } = metadata as { frequency: string };
    // Advance from now so a worker restart catches up once. A competing
    // worker or a changed setting invalidates the original due time.
    await prisma.$transaction(async (tx) => {
      if (projectId) {
        const enabled = await tx.$queryRaw<{ id: string }[]>`
          SELECT id FROM project WHERE id = ${projectId} AND "userId" = ${userId}
          AND NOT "monitoringPaused" FOR SHARE`;
        if (!enabled.length) return;
      }
      const claimed = await tx.route.updateMany({
        where: { id, userId, nextScanAt },
        data: { nextScanAt: nextScanTime(frequency, now) },
      });
      if (!claimed.count) return;
      const active = await tx.scanJob.findFirst({
        where: {
          routeId: id,
          userId,
          ...activeScanWhere(now),
        },
        select: { id: true },
      });
      if (!active)
        await tx.scanJob.create({
          data: { routeId: id, userId, dispatchPending: true },
        });
    });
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
      status: { notIn: ["FAILED", "COMPLETED"] },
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

export function startMonitor() {
  const queue = new Queue<ScanJobData>(config.redis.queueId, {
    connection: getRedisConnection(),
  });
  let stopped = false;
  let cleanup: Promise<void> | undefined;
  let timer: NodeJS.Timeout;
  let nextExpirySweep = 0;
  async function tick() {
    try {
      await dispatch(queue);
      await scheduleDue(new Date());
      if (Date.now() >= nextExpirySweep) {
        await prisma.pageDiscovery.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        });
        await removeExpiredGuests();
        nextExpirySweep = Date.now() + 60_000;
      }
      cleanup ??= removeCaptures()
        .catch((error) => logger.error("Could not remove old captures", error))
        .finally(() => {
          cleanup = undefined;
        });
    } catch (error) {
      logger.error("Could not process page schedules", error);
    } finally {
      if (!stopped)
        timer = setTimeout(() => {
          running = tick();
        }, 3000);
    }
  }
  let running = tick();
  return async () => {
    stopped = true;
    clearTimeout(timer);
    await running;
    await cleanup;
    await queue.close();
  };
}
