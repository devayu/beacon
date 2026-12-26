/** JSON sent by our own pages, or null for anything else: another site, too much of it, or not an object. */
export async function smallBody(request: Request, limit = 10_000): Promise<Record<string, unknown> | null> {
  if (request.headers.get("sec-fetch-site") !== "same-origin") return null;
  if (!(Number(request.headers.get("content-length")) <= limit)) return null;
  const body: unknown = await request.json().catch(() => null);
  return body && typeof body === "object" ? (body as Record<string, unknown>) : null;
}
