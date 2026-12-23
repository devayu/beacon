import http from "node:http";
import https from "node:https";
import { publicAddress } from "./public-proxy";

/** Sends to an address someone typed in. In production it must be public, and
 * the checked address is the one dialled. Redirects aren't followed. */
export async function send(
  address: string,
  options: { method?: string; headers?: Record<string, string>; body?: string } = {},
): Promise<{ status: number; body: string }> {
  const url = new URL(address);
  if (url.protocol !== "https:" && process.env.NODE_ENV === "production") throw new Error("Only HTTPS addresses are allowed");
  const ip = process.env.NODE_ENV === "production" ? await publicAddress(url) : undefined;
  const client = url.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const request = client.request(
      url,
      {
        method: options.method ?? "GET",
        agent: false,
        headers: {
          "user-agent": "Beacon",
          ...(options.body !== undefined
            ? { "content-type": "application/json", "content-length": String(Buffer.byteLength(options.body)) }
            : {}),
          ...options.headers,
        },
        ...(ip
          ? {
              lookup: (_host: string, opts: { all?: boolean }, done: (...args: unknown[]) => void) => {
                const family = ip.includes(":") ? 6 : 4;
                if (opts.all) done(null, [{ address: ip, family }]);
                else done(null, ip, family);
              },
            }
          : {}),
      } as https.RequestOptions,
      (response) => {
        const parts: Buffer[] = [];
        let size = 0;
        response.on("data", (part: Buffer) => {
          size += part.length;
          if (size < 1_000_000) parts.push(part);
          else request.destroy(new Error("The reply was too large"));
        });
        response.on("end", () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(parts).toString("utf8") }));
        response.on("error", reject);
      },
    );
    request.setTimeout(15_000, () => request.destroy(new Error("No reply within 15 seconds")));
    request.on("error", reject);
    request.end(options.body);
  });
}
