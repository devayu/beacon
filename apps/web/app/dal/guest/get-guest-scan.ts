import "server-only";
import { cookies } from "next/headers";
import { activeScanWhere, guestLifetime, prisma } from "@beacon/db";
import { readRuns } from "@/app/dal/overview/get-last-runs";
import { readRoutes } from "@/app/dal/routes/get-routes";
import { getViewer } from "@/lib/get-session";

export const freeScanCookie = "beacon-free-scan";

/** Where this browser is with its one free scan. A failed scan doesn't use it. */
export async function getFreeScan(): Promise<
  { state: "unused" } | { state: "report"; id: string } | { state: "used" }
> {
  const viewer = await getViewer();
  // No temporary session: the report was saved, expired or never made.
  if (!viewer?.isAnonymous)
    return {
      state: (await cookies()).has(freeScanCookie) ? "used" : "unused",
    };
  const scan = await prisma.scanJob.findFirst({
    where: {
      userId: viewer.id,
      OR: [{ status: "COMPLETED" }, activeScanWhere()],
    },
    select: { id: true },
  });
  return scan ? { state: "report", id: scan.id } : { state: "unused" };
}

/** One scan as seen by its owner, whether a visitor or an account. */
export async function getGuestReport(id: string) {
  const viewer = await getViewer();
  if (!viewer) return null;
  const scan = await prisma.scanJob.findFirst({
    where: { id, userId: viewer.id },
    select: { routeId: true, route: { select: { url: true } } },
  });
  if (!scan) return null;
  if (!viewer.isAnonymous) return { savedTo: scan.routeId };
  const [[page], history] = await Promise.all([
    readRoutes({ id: scan.routeId, userId: viewer.id }),
    readRuns({ userId: viewer.id }, scan.routeId),
  ]);
  return {
    page: page!,
    history,
    expiresAt: new Date(viewer.createdAt.getTime() + guestLifetime),
  };
}
