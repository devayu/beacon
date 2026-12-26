import { after } from "next/server";
import { smallBody } from "@/lib/small-body";

/** Page names only. An id or a share link's token doesn't fit, and is replaced before it's sent: `/share/[token]`. */
const page = /^\/(?:(?:[a-z][a-z-]{0,29}|\[[a-zA-Z]{1,20}\])(?:\/|$)){0,8}$/;

/** Counts a visit in Umami. It never stores the visitor's IP address, only the place and device it works out from it. */
export async function POST(request: Request) {
  const { VISITS_URL: url, VISITS_SITE_ID: website } = process.env;
  const body = url && website ? await smallBody(request, 1000) : null;
  if (url && typeof body?.page === "string" && page.test(body.page)) {
    const from = typeof body.from === "string" && /^https?:\/\/[\w.-]+\/$/.test(body.from) ? body.from : undefined;
    // Not awaited: nobody should wait for being counted.
    after(() => fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "User-Agent": request.headers.get("user-agent") ?? "" },
      body: JSON.stringify({
        type: "event",
        payload: {
          website, url: body.page, referrer: from, hostname: request.headers.get("host"),
          language: request.headers.get("accept-language")?.split(/[,;]/)[0],
          ip: request.headers.get("x-real-ip") ?? undefined,
        },
      }),
      signal: AbortSignal.timeout(5000),
    }).then((response) => response.body?.cancel()).catch(() => undefined));
  }
  return new Response(null, { status: 204 });
}
