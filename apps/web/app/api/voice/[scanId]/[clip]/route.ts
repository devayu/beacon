import { prisma } from "@beacon/db";
import { toReading } from "@/app/dal/overview/get-last-runs";
import { capturesWhere } from "@/lib/capture-access";
import { isHuman } from "@/lib/listening";
import { getClip, humanVoice, voiceSelect } from "@/lib/voice";

export const maxDuration = 60;

/** Part of a saved reading in a human voice. The text always comes from the
 * report, so this can't be used to read out anything else. */
export async function GET(request: Request, { params }: { params: Promise<{ scanId: string; clip: string }> }) {
  const { scanId, clip } = await params;
  const voice = new URL(request.url).searchParams.get("voice");
  if (!/^\d{1,5}$/.test(clip) || !isHuman(voice)) return new Response(null, { status: 404 });
  const access = await capturesWhere();
  if (!access) return new Response(null, { status: 401 });
  const scan = await prisma.scanJob.findFirst({
    where: { AND: [{ id: scanId, status: "COMPLETED" }, access.scan] },
    select: { ...voiceSelect, spoken: { select: { status: true, result: true, error: true } } },
  });
  const reading = scan && toReading(scan.spoken);
  if (reading?.state !== "done" || humanVoice(scan!) !== "ready") return new Response(null, { status: 404 });

  const made = await getClip(reading.page, Number(clip), voice);
  if (!made) return new Response(null, { status: 404 });
  if (made === "unavailable") return new Response(null, { status: 503 });
  return Response.json(
    { audio: Buffer.from(made.audio).toString("base64"), times: made.times },
    { headers: { "Cache-Control": "private, max-age=3600", Vary: "Cookie" } },
  );
}
