import { prisma, type Prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { getRedisConnection } from "@beacon/redis";

// Kept alive by the screen reader. Without it, scans don't wait for a reading.
const signal = "beacon:screen-reader";
const attempts = 2;

export const announceReader = () => getRedisConnection().set(signal, "on", "EX", 600);

export async function readerIsOn() {
  try {
    return (await getRedisConnection().exists(signal)) === 1;
  } catch (error) {
    logger.warn("Could not tell if the screen reader is on", error);
    return false;
  }
}

/** Queues a scan for the screen reader, together with its saved result. */
export async function askForReading(tx: Prisma.TransactionClient, scanJobId: string) {
  const { main, viewport } = await tx.scanJob.findUniqueOrThrow({
    where: { id: scanJobId },
    select: { main: true, viewport: true },
  });
  // The other screen sizes mostly show the same content.
  if (!main && viewport !== "desktop") return;
  const fresh = { status: "PENDING" as const, attempts: 0, error: null, completedAt: null };
  await tx.screenReaderCheck.upsert({ where: { scanJobId }, create: { scanJobId }, update: fresh });
}

export type Claimed = { scanJobId: string; attempts: number };

/** Takes the next page to read. Accounts never wait behind free scans. */
export async function claimReading(): Promise<Claimed | undefined> {
  const [next] = await prisma.$queryRaw<Claimed[]>`
    UPDATE screen_reader_check SET status = 'SCANNING', attempts = attempts + 1, "updatedAt" = ${new Date()}
    WHERE "scanJobId" = (
      SELECT c."scanJobId" FROM screen_reader_check c
      JOIN scan_job s ON s.id = c."scanJobId" JOIN route r ON r.id = s."routeId" JOIN "user" u ON u.id = r."userId"
      WHERE c.status = 'PENDING'
      ORDER BY u."isAnonymous" IS TRUE, c."createdAt" LIMIT 1 FOR UPDATE OF c SKIP LOCKED)
    RETURNING "scanJobId", attempts`;
  return next;
}

// A reading that was taken over by another worker may not be overwritten.
const claimed = ({ scanJobId, attempts }: Claimed) => ({ scanJobId, attempts, status: "SCANNING" as const });

export const saveReading = (claim: Claimed, result: Prisma.InputJsonValue) =>
  prisma.screenReaderCheck.updateMany({
    where: claimed(claim),
    data: { status: "COMPLETED", result, error: null, completedAt: new Date() },
  });

export const failReading = (claim: Claimed, error: string, final: boolean) =>
  prisma.screenReaderCheck.updateMany({
    where: claimed(claim),
    data:
      final || claim.attempts >= attempts
        ? { status: "FAILED", error, completedAt: new Date() }
        : { status: "PENDING" },
  });

/** Puts back a page the screen reader was stopped in the middle of. */
export const releaseReading = (claim: Claimed) =>
  prisma.screenReaderCheck.updateMany({ where: claimed(claim), data: { status: "PENDING", attempts: claim.attempts - 1 } });

/** Reports shouldn't promise a reading that is never going to happen. */
export async function failMissedReadings(now = Date.now()) {
  const stopped = { status: "SCANNING" as const, updatedAt: { lt: new Date(now - 10 * 60_000) } };
  await prisma.screenReaderCheck.updateMany({ where: { ...stopped, attempts: { lt: attempts } }, data: { status: "PENDING" } });
  await prisma.screenReaderCheck.updateMany({
    where: { OR: [stopped, { status: "PENDING", createdAt: { lt: new Date(now - 24 * 60 * 60_000) } }] },
    data: { status: "FAILED", error: "The screen reader wasn’t available.", completedAt: new Date(now) },
  });
}
