import { getFrame } from "@/app/dal/journeys";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const frame = await getFrame((await params).id);
  if (!frame) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(frame.image), {
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "private, max-age=3600, immutable",
      Vary: "Cookie",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
