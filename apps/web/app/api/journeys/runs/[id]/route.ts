import { getRunProgress } from "@/app/dal/journeys";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const progress = await getRunProgress((await params).id);
  if (!progress) return Response.json({ error: "Run unavailable" }, { status: 404 });
  return Response.json(progress, { headers: { "Cache-Control": "no-store" } });
}
