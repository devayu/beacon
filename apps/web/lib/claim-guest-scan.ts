import { prisma } from "@beacon/db";

/** Moves a visitor's scan into the account they just signed up for or into. */
export async function claimGuestScan(guestId: string, userId: string) {
  if (guestId === userId) return;
  await prisma.$transaction(async (tx) => {
    // Serialize with the expiry sweep in the scanner.
    const guest = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "user" WHERE id = ${guestId} AND "isAnonymous" FOR UPDATE`;
    if (!guest.length) return;
    const pages = await tx.route.findMany({
      where: { userId: guestId },
      select: { id: true, url: true },
    });
    for (const page of pages) {
      const { host, origin, href } = new URL(page.url);
      // Updating the project serializes this with imports for the same site.
      const project = await tx.project.upsert({
        where: { userId_host: { userId, host } },
        create: { userId, host },
        update: { host },
      });
      // The account may already have this page. Older rows omit the root slash.
      const existing = await tx.route.findFirst({
        where: {
          userId,
          url: { in: href === origin + "/" ? [href, origin] : [href] },
        },
        select: { id: true },
      });
      await tx.scanJob.updateMany({
        where: { routeId: page.id, userId: guestId },
        data: { userId, ...(existing ? { routeId: existing.id } : {}) },
      });
      if (existing) await tx.route.delete({ where: { id: page.id } });
      else
        await tx.route.update({
          where: { id: page.id },
          data: { userId, projectId: project.id },
        });
    }
  });
}
