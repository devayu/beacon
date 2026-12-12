import { prisma } from "@beacon/db";
import { uploadUrl } from "@/lib/capture-src";
import { getServerUser } from "@/lib/get-session";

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

  const user = await getServerUser();
  if (!user) return new Response(null, { status: 401 });
  const scan = await prisma.scanJob.findFirst({
    where: { id, userId: user.id, status: "COMPLETED" },
    select: { thumbnailUrl: true, screenshotUrl: true, violationsScreenshotUrl: true },
  });
  const url = scan?.[kind];
  if (!url || !uploadUrl.test(url)) return new Response(null, { status: 404 });

  // Stream through the app's existing connection. Never forward session
  // headers to storage or accept a user-supplied upstream URL.
  const response = await fetch(url, {
    redirect: "error",
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  }).catch(() => null);
  if (!response?.ok) return Response.redirect(url, 307);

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
