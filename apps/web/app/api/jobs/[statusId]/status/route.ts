import { getServerUser } from "@/lib/get-session";
import { prisma } from "@beacon/db";
import { NextResponse } from "next/server";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ statusId: string }> },
) {
  const user = await getServerUser();
  if (!user)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { statusId } = await params;
  const status = await prisma.scanJob.findUnique({
    where: { id: statusId, userId: user.id, route: { userId: user.id } },
    select: { status: true, paused: true },
  });
  if (!status) {
    return NextResponse.json(
      { error: "Scan status unavailable" },
      { status: 404 },
    );
  }
  const step = status.paused ? "PAUSED" : status.status;
  const states = {
    PENDING: [0, "Waiting for scanner…"],
    SCANNING: [15, "Scanning page…"],
    PROCESSING_SCREENSHOTS: [40, "Saving screenshots…"],
    SCAN_COMPLETE: [60, "Scoring findings…"],
    AI_QUEUED: [60, "Waiting for analysis…"],
    AI_PROCESSING: [80, "Analyzing findings…"],
    COMPLETED: [100, "Scan complete"],
    FAILED: [0, "Scan failed"],
    PAUSED: [0, "Scan paused"],
  } as const;
  const [progress, message] = states[step];
  return NextResponse.json({ step, progress, message });
}
