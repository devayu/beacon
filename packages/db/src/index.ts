import { CronExpressionParser } from "cron-parser";
import { PrismaClient, ScanStatus } from "../generated/prisma";

declare global {
  var __prisma: PrismaClient | undefined;
}

let prisma: PrismaClient;

if (process.env.NODE_ENV === "production") {
  prisma = new PrismaClient();
} else {
  if (!global.__prisma) {
    global.__prisma = new PrismaClient({
      log: ["warn", "error"],
    });
  }
  prisma = global.__prisma;
}

export { prisma };
export * from "../generated/prisma";

export function nextScanTime(frequency: string, now = new Date()) {
  return CronExpressionParser.parse(frequency, { currentDate: now, tz: "UTC" })
    .next()
    .toDate();
}

// A paused run stays resumable even when it has been idle longer than the
// stale worker timeout. Resuming updates updatedAt and renews the window.
export function activeScanWhere(now = new Date()) {
  return {
    status: { notIn: [ScanStatus.COMPLETED, ScanStatus.FAILED] },
    OR: [
      { paused: true },
      { updatedAt: { gt: new Date(now.getTime() - 15 * 60_000) } },
    ],
  };
}

// The same database run can be delivered more than once after a pause.
// Check the revision before expensive work and when committing its result.
export function runWhere(id: string, revision = 0) {
  return {
    id,
    revision,
    paused: false,
    status: { notIn: [ScanStatus.COMPLETED, ScanStatus.FAILED] },
  };
}

export async function checkRun(id: string, revision = 0) {
  const run = await prisma.scanJob.findUnique({
    where: runWhere(id, revision),
    select: { status: true },
  });
  if (!run) throw new Error("Scan is no longer active");
  return run;
}

/** How long a free scan is kept when the visitor doesn't sign up. */
export const guestLifetime = 24 * 60 * 60_000;
