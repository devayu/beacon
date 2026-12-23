import { capturesWhere } from "@/lib/capture-access";
import { prisma } from "@beacon/db";
import { NextResponse } from "next/server";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ statusId: string }> },
) {
  const access = await capturesWhere();
  if (!access)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { statusId } = await params;
  const status = await prisma.scanJob.findFirst({
    where: { AND: [{ id: statusId }, access.scan] },
    select: { status: true, paused: true, error: true },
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
    FAILED: [0, status.error ?? "Scan failed"],
    BLOCKED: [0, status.error ?? "Beacon couldn’t reach this page"],
    CANCELLED: [0, "Scan cancelled"],
    PAUSED: [0, "Scan paused"],
  } satisfies Record<string, [number, string]>;
  const [progress, message] = states[step];
  return NextResponse.json({ step, progress, message });
}
