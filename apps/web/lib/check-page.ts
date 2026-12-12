import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { gunzipSync } from "node:zlib";
import ipaddr from "ipaddr.js";

const blocked =
  "Enter a public web page URL. Private network addresses aren’t supported.";
const unreachable =
  "We couldn’t reach this page. Check the address or try again later.";
const timedOut = "The site took too long to respond. Try again in a moment.";
const redirectCodes = new Set([301, 302, 303, 307, 308]);

function isPublic(address: string) {
  const ip = ipaddr.parse(address);
  return (
    ip.range() === "unicast" &&
    (ip.kind() === "ipv4" || ip.match(ipaddr.IPv6.parse("2000::"), 3))
  );
}

// The trusted local dev stack scans /demo and loopback HTTP fixtures.
function localDevelopment(url: URL) {
  return (
    process.env.NODE_ENV === "development" &&
    process.env.BETTER_AUTH_URL === "http://localhost:3001" &&
    ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    Number(url.port) >= 1024
  );
}

function requestPage(
  url: URL,
  signal: AbortSignal,
  local: boolean,
  document: boolean,
) {
  const client = url.protocol === "https:" ? https : http;
  return new Promise<http.IncomingMessage>((resolve, reject) => {
    const req = client.get(
      url,
      {
        signal,
        agent: false,
        headers: {
          Accept: document
            ? "application/xml,text/xml,text/plain,*/*"
            : "text/html,application/xhtml+xml",
          "User-Agent": "Beacon URL check",
        },
        // Validate the addresses used by the socket itself, with no second DNS lookup.
        lookup(hostname, options, callback) {
          lookup(hostname, { all: true, order: "ipv4first" }).then(
            (answers) => {
              const first = answers[0];
              if (
                !first ||
                !answers.every(({ address }) =>
                  local
                    ? ipaddr.parse(address).range() === "loopback"
                    : isPublic(address),
                )
              ) {
                callback(new Error(blocked), "", 0);
                return;
              }
              if (options.all) callback(null, answers);
              else callback(null, first.address, first.family);
            },
            (error) => callback(error, "", 0),
          );
        },
      },
      resolve,
    );
    req.on("error", reject);
  });
}

async function readDocument(response: http.IncomingMessage, maxBytes: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of response) {
    size += chunk.length;
    if (size > maxBytes) throw new Error("Document too large");
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks);
  return (
    body[0] === 0x1f && body[1] === 0x8b
      ? gunzipSync(body, { maxOutputLength: maxBytes })
      : body
  ).toString("utf8");
}

// Page checks discard the body. Discovery reads bounded documents and keeps
// every redirect on the same site, including in local development.
export async function requestSite(
  start: URL,
  signal = AbortSignal.timeout(8000),
  maxBytes = 0,
): Promise<{ error: string } | { url: URL; body: string }> {
  let page = start;
  try {
    for (let redirects = 0; redirects <= 5; redirects++) {
      if (
        !["http:", "https:"].includes(page.protocol) ||
        page.username ||
        page.password ||
        (maxBytes && page.origin !== start.origin)
      )
        return { error: blocked };

      const local = localDevelopment(start) && start.origin === page.origin;
      const hostname = page.hostname.replace(/^\[|\]$/g, "");
      // Literal addresses bypass Node's lookup hook.
      if (!local && page.port)
        return {
          error: "Use the standard HTTP or HTTPS port for public pages.",
        };
      if (
        !local &&
        (hostname === "localhost" ||
          (ipaddr.isValid(hostname) && !isPublic(hostname)))
      )
        return { error: blocked };

      const response = await requestPage(page, signal, local, !!maxBytes);
      try {
        const { statusCode, headers } = response;
        if (!statusCode) return { error: unreachable };
        if (redirectCodes.has(statusCode) && headers.location) {
          page = new URL(headers.location, page);
          continue;
        }
        if (statusCode === 404 || statusCode === 410)
          return { error: "Page not found. Check the path and try again." };
        if (statusCode === 401 || statusCode === 403)
          return {
            error:
              "This site blocked access. Use a page Beacon can open without signing in.",
          };
        if (statusCode === 429)
          return { error: "The site is limiting requests. Try again later." };
        if (statusCode >= 500)
          return {
            error: "The site returned a server error. Try again later.",
          };
        if (statusCode < 200 || statusCode >= 300)
          return { error: unreachable };
        return {
          url: page,
          body: maxBytes ? await readDocument(response, maxBytes) : "",
        };
      } finally {
        response.destroy();
      }
    }
    return { error: "Too many redirects. Enter the final page URL." };
  } catch (error) {
    if (signal.aborted) return { error: timedOut };
    if (error instanceof Error && error.message === blocked)
      return { error: blocked };
    return { error: unreachable };
  }
}

export async function checkPage(url: string): Promise<string | null> {
  const response = await requestSite(new URL(url));
  return "error" in response ? response.error : null;
}
