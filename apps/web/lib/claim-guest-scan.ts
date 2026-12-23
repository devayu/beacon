import { prisma } from "@beacon/db";
import { ensureWorkspace } from "./ensure-workspace";

/** Moves a visitor's scan into the workspace of the account they just used. */
export async function claimGuestScan(guestId: string, user: { id: string; name: string }) {
  if (guestId === user.id) return;
  const organizationId = await ensureWorkspace(user);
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
        where: { organizationId_host: { organizationId, host } },
        create: { organizationId, userId: user.id, host, alerts: { create: {} } },
        update: { host, archivedAt: null },
      });
      // The workspace may already have this page. Older rows omit the root slash.
      const existing = await tx.route.findFirst({
        where: {
          projectId: project.id,
          url: { in: href === origin + "/" ? [href, origin] : [href] },
        },
        select: { id: true },
      });
      await tx.scanJob.updateMany({
        where: { routeId: page.id, userId: guestId },
        // Its issues are recorded now that there's a website to hold them.
        data: { userId: user.id, settled: false, ...(existing ? { routeId: existing.id } : {}) },
      });
      if (existing) await tx.route.delete({ where: { id: page.id } });
      else
        await tx.route.update({
          where: { id: page.id },
          data: { userId: user.id, projectId: project.id },
        });
    }
  });
}
