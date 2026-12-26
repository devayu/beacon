import { prisma } from "@beacon/db";
import { captureStore } from "@beacon/core/build/captures";
import { remoteCapture } from "@/lib/capture-src";
import { capturesWhere } from "@/lib/capture-access";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ id: string; kind: string }> },
) {
  const { id, kind } = await params;
  if (
    kind !== "thumbnailUrl" &&
    kind !== "screenshotUrl" &&
    kind !== "violationsScreenshotUrl"
  )
    return new Response(null, { status: 404 });

  const access = await capturesWhere();
  if (!access) return new Response(null, { status: 401 });
  const scan =
    (await prisma.scanJob.findFirst({
      where: { AND: [{ id, status: "COMPLETED" }, access.scan] },
      select: { thumbnailUrl: true, screenshotUrl: true, violationsScreenshotUrl: true },
    })) ??
    (access.project &&
      (await prisma.journeyCheckpoint
        .findFirst({
          where: { id, run: { journey: { project: access.project } } },
          select: { thumbnailUrl: true, screenshotUrl: true },
        })
        .then((step) => step && { ...step, violationsScreenshotUrl: null })));
  const url = scan?.[kind];
  if (!url || !remoteCapture.test(url)) return new Response(null, { status: 404 });

  // Stream through the app's existing connection. Never forward session
  // headers to storage or accept a user-supplied upstream URL.
  const store = url.startsWith("r2:") ? captureStore() : null;
  const response = await (store
    ? store.get(url)
    : fetch(url, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000) })
  ).catch(() => null);
  if (!response?.ok) return new Response(null, { status: response?.status === 404 ? 404 : 502 });

  const type = response.headers.get("content-type")?.split(";")[0];
  if (type !== "image/png" && type !== "image/webp")
    return new Response(null, { status: 502 });
  return new Response(response.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "private, max-age=3600, immutable",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
