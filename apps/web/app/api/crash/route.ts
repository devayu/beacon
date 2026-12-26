import { report } from "@beacon/logger";
import { smallBody } from "@/lib/small-body";

export async function POST(request: Request) {
  const body = await smallBody(request, 40_000);
  if (typeof body?.message === "string" && typeof body.stack === "string")
    report({ name: String(body.name), message: body.message, stack: body.stack }, "browser", "javascript");
  return new Response(null, { status: 204 });
}
