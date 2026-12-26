/**
 * Sends crashes to the error tracker named in ERRORS_DSN (GlitchTip, or anything that speaks Sentry's format).
 * Without it nothing is sent. Reports hold what broke and where in our code. Never page addresses, form values,
 * request bodies or who was signed in: messages are scrubbed here, so callers can't forget.
 */
type Frame = { function: string; filename: string; lineno: number; colno: number };
type Crash = { name?: string; message?: string; stack?: string; cause?: unknown };

export function scrub(text: string) {
  return text
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/[^\s"'`)>]+/gi, "[address]")
    .replace(/[^\s"'`<(]+@[^\s"'`>)]+\.[a-z]+/gi, "[email]")
    .replace(/\b\d{1,3}(?:\.\d{1,3}){3}\b/g, "[ip]")
    .replace(/\b(?=[\w-]*\d)[\w-]{16,}\b/g, "[id]")
    .slice(0, 300);
}

/** Playwright adds its call log below the first line. Prisma puts the query first and the problem last. */
function problem({ name = "", message = "" }: Crash) {
  const lines = message.split("\n").map((line) => line.trim()).filter(Boolean);
  return scrub((name.startsWith("PrismaClient") ? lines.at(-1) : lines[0]) ?? "");
}

export function frames(stack = ""): Frame[] {
  const found: Frame[] = [];
  for (const line of stack.split("\n").slice(0, 60)) {
    // "at name (file:1:2)" and "at file:1:2" in Node and Chrome, "name@file:1:2" in Firefox and Safari.
    const match = /^\s*(?:at (?:(.+?) \()?|(.*?)@)(.+?):(\d+):(\d+)\)?$/.exec(line);
    if (!match) continue;
    const filename = match[3]!.replace(/^(?:file:\/\/|https?:\/\/[^/]+)/, "").replace(/[?#].*$/, "");
    found.push({
      function: scrub(match[1] || match[2] || "?"), filename: filename.slice(0, 200),
      lineno: Number(match[4]), colno: Number(match[5]),
    });
  }
  // The format wants the place it broke last.
  return found.slice(0, 40).reverse();
}

function event(error: Crash, where: string, platform: string) {
  const chain: Crash[] = [];
  for (let next: unknown = error; next && typeof next === "object" && chain.length < 3; next = (next as Crash).cause)
    chain.push(next as Crash);
  return {
    platform, level: "error", transaction: scrub(where),
    server_name: process.cwd().split("/").pop(),
    environment: (process.env.BEACON_URL || process.env.BETTER_AUTH_URL || "").replace(/^https?:\/\//, "") || "local",
    release: process.env.SOURCE_COMMIT?.slice(0, 12),
    exception: {
      values: chain.reverse().map((item) => ({
        type: scrub(String(item.name || "Error")), value: problem({ ...item, name: String(item.name ?? ""), message: String(item.message ?? "") }),
        stacktrace: { frames: frames(String(item.stack ?? "")) },
      })),
    },
  };
}

// Browsers have their own share, so a visitor can't use up the server's.
const sent = new Map<string, number>();
let minute = 0;
const sending = new Set<Promise<unknown>>();

export function report(error: unknown, where = "", platform = "node") {
  const dsn = process.env.ERRORS_DSN;
  if (!dsn || !error || typeof error !== "object") return;
  // Something that fails in a loop shouldn't send thousands.
  const now = Math.floor(Date.now() / 60_000);
  if (now !== minute) { minute = now; sent.clear(); }
  sent.set(platform, (sent.get(platform) ?? 0) + 1);
  if (sent.get(platform)! > 20) return;
  try {
    const { origin, pathname, username } = new URL(dsn);
    const id = globalThis.crypto.randomUUID().replace(/-/g, "");
    const time = new Date().toISOString();
    const body = [{ event_id: id, sent_at: time }, { type: "event" }, { ...event(error as Crash, where, platform), event_id: id, timestamp: time }];
    const request = fetch(`${origin}/api${pathname}/envelope/`, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=beacon/1, sentry_key=${username}` },
      body: body.map((part) => JSON.stringify(part)).join("\n"),
      signal: AbortSignal.timeout(5000),
    }).then((response) => response.body?.cancel()).catch(() => undefined);
    sending.add(request);
    void request.finally(() => sending.delete(request));
  } catch {
    // Reporting a crash must never cause another one.
  }
}

/** Before a process ends, so its last crash gets out. */
export const reported = () => Promise.all(sending);
