"use server";
import { ServerActionResponse } from "@/lib/error";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { activeScanWhere, prisma } from "@beacon/db";

export const scheduleScan = async (
  id: string,
): Promise<
  ServerActionResponse<{
    jobDbId: string;
    statusId: string;
  }>
> => {
  const user = await checkUnauthorizedAccess();

  if (typeof id !== "string") return { error: "Invalid page" };
  const run = await prisma.$transaction(async (tx) => {
    const [page] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM route WHERE id = ${id} AND "userId" = ${user.id} FOR UPDATE`;
    if (!page) return null;
    if (
      await tx.scanJob.findFirst({
        where: { routeId: id, userId: user.id, ...activeScanWhere() },
        select: { id: true },
      })
    )
      return null;
    const job = await tx.scanJob.create({
      data: { routeId: id, userId: user.id, dispatchPending: true },
    });
    return job.id;
  });
  if (!run)
    return { error: "Page unavailable or a scan is already in progress." };
  // The Railway monitor dispatches all runs from the same durable outbox.
  return { jobDbId: run, statusId: run };
};
