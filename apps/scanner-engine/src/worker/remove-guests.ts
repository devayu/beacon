import { guestLifetime, prisma } from "@beacon/db";

// Free scans last a day unless the visitor signs up, which moves them to the
// new account first. Lock the visitor so a sign-up and this sweep can't overlap.
export async function removeExpiredGuests() {
  const before = new Date(Date.now() - guestLifetime);
  await prisma.guestAttempt.deleteMany({
    where: { createdAt: { lte: before } },
  });
  const expired = await prisma.user.findMany({
    where: { isAnonymous: true, createdAt: { lte: before } },
    orderBy: { createdAt: "asc" },
    take: 100,
    select: { id: true },
  });
  for (const { id } of expired) {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "user" WHERE id = ${id} AND "isAnonymous" FOR UPDATE`;
      if (!locked.length) return;
      const jobs = await tx.$queryRaw<
        {
          screenshotUrl: string | null;
          thumbnailUrl: string | null;
          violationsScreenshotUrl: string | null;
        }[]
      >`
        SELECT "screenshotUrl", "thumbnailUrl", "violationsScreenshotUrl"
        FROM scan_job WHERE "userId" = ${id} FOR UPDATE`;
      const urls = jobs
        .flatMap((job) => [
          job.screenshotUrl,
          job.thumbnailUrl,
          job.violationsScreenshotUrl,
        ])
        .filter((url): url is string => !!url);
      if (urls.length)
        await tx.pendingCaptureDeletion.createMany({
          data: urls.map((url) => ({ url })),
          skipDuplicates: true,
        });
      await tx.scanJob.deleteMany({ where: { userId: id } });
      await tx.route.deleteMany({ where: { userId: id } });
      await tx.user.delete({ where: { id } });
    });
  }
}
