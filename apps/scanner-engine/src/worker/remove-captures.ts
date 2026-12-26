import { rm } from "node:fs/promises";
import { join } from "node:path";
import { prisma } from "@beacon/db";
import { captureStore, storedCapture } from "@beacon/core/build/captures";
import { config } from "../config";

// Deletion is durable even if storage is temporarily unavailable. Only touch
// generated filenames, and never remove a capture still used by another run.
export async function removeCaptures() {
  const store = captureStore();
  // Without a bucket the ones on this disk can still go.
  const pending = await prisma.pendingCaptureDeletion.findMany({
    where: store
      ? undefined
      : { url: { startsWith: "/api/screenshots/" } },
    orderBy: { url: "asc" },
    take: 100,
  });
  if (!pending.length) return;
  const urls = pending.map((item) => item.url);
  const used = await prisma.scanJob.findMany({
    where: {
      OR: [
        { screenshotUrl: { in: urls } },
        { thumbnailUrl: { in: urls } },
        { violationsScreenshotUrl: { in: urls } },
      ],
    },
    select: { screenshotUrl: true, thumbnailUrl: true, violationsScreenshotUrl: true },
  });
  const checkpoints = await prisma.journeyCheckpoint.findMany({
    where: { OR: [{ screenshotUrl: { in: urls } }, { thumbnailUrl: { in: urls } }] },
    select: { screenshotUrl: true, thumbnailUrl: true },
  });
  const keep = new Set([
    ...used.flatMap((job) => [job.screenshotUrl, job.thumbnailUrl, job.violationsScreenshotUrl]),
    ...checkpoints.flatMap((item) => [item.screenshotUrl, item.thumbnailUrl]),
  ]);
  const remote: string[] = [];
  const done: string[] = [];
  for (const url of urls) {
    if (!keep.has(url)) {
      const local =
        /^\/api\/screenshots\/([a-f0-9-]+(?:_violations|_thumb)?\.(?:png|webp))$/.exec(url);
      if (local)
        await rm(
          join(config.scanner.defaultOutputDir, "screenshots", local[1]),
          { force: true },
        );
      else if (storedCapture.test(url)) {
        remote.push(url);
        continue;
      }
    }
    done.push(url);
  }
  if (done.length)
    await prisma.pendingCaptureDeletion.deleteMany({
      where: { url: { in: done } },
    });
  if (remote.length && store) {
    // R2 allows a thousand at once, but only signed with MD5. A hundred small requests do.
    for (let i = 0; i < remote.length; i += 10) await Promise.all(remote.slice(i, i + 10).map(store.remove));
    await prisma.pendingCaptureDeletion.deleteMany({
      where: { url: { in: remote } },
    });
  }
}
