import { getServerUser } from "@/lib/get-session";
import { getCache } from "@beacon/redis";
import { NextResponse } from "next/server";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ statusId: string }> }
) {
  const user = await getServerUser();
  if (!user)
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const { statusId } = await params;
  const status = await getCache(`scan:${user.id}:${statusId}`);
  if (!status) {
    return NextResponse.json(
      { error: "Scan status unavailable" },
      { status: 404 }
    );
  }
  return NextResponse.json(status);
}
