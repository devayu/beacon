// Measures what Beacon's scanner finds on pages with known faults.
//   node bench/run.mjs [w3c|gds|own]     Build first: pnpm run build
// w3c: the W3C's ACT rule examples. gds: the UK government's tool audit pages.
// own: bench/pages.mjs. The first two download to .bench-cache, one time.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { pages, render } from "./pages.mjs";

for (const name of ["UPSTASH_REDIS_URL", "REDIS_SCAN_QUEUE_ID", "REDIS_AI_QUEUE_ID"]) process.env[name] ??= "unused";
const { AccessibilityScanner } = await import("../build/services/scanner.js").then((m) => m.default ?? m);
const { criteriaFor, standards } = await import("@beacon/core").then((m) => m.default ?? m);
const required = new Set(criteriaFor("wcag22-aa").map((c) => c.id));

const cache = join(dirname(fileURLToPath(import.meta.url)), "../.bench-cache");
mkdirSync(cache, { recursive: true });
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".xml": "application/xml", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif", ".mp4": "video/mp4", ".mp3": "audio/mpeg", ".vtt": "text/vtt" };

/** Unpacks a GitHub repository into the cache, the first time only. */
async function repository(name, repo) {
  const folder = join(cache, name);
  if (existsSync(folder)) return folder;
  const archive = folder + ".tgz";
  if (!existsSync(archive)) {
    const response = await fetch(`https://codeload.github.com/${repo}/tar.gz/HEAD`);
    if (!response.ok) throw new Error(`${repo}: ${response.status}`);
    writeFileSync(archive, Buffer.from(await response.arrayBuffer()));
  }
  mkdirSync(folder);
  execFileSync("tar", ["xzf", archive, "-C", folder, "--strip-components=1"]);
  return folder;
}
const server = createServer(async (request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
  try {
    let body = null;
    if (path.startsWith("/WAI/content-assets/wcag-act-rules/")) body = readFileSync(join(cache, "w3c", path.slice(4)));
    else if (path.startsWith("/gds/")) body = readFileSync(join(cache, path));
    else if (path.startsWith("/own/")) {
      const [, , id, kind] = path.split("/");
      body = render(pages.find((page) => page.id === id), kind);
    }
    if (body === null) throw new Error("missing");
    response.setHeader("content-type", types[extname(path)] ?? "text/html; charset=utf-8");
    response.end(body);
  } catch {
    response.writeHead(404).end("Not found");
  }
}).listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const origin = `http://127.0.0.1:${server.address().port}`;

const suites = {
  async w3c() {
    const list = JSON.parse(readFileSync(join(await repository("w3c", "w3c/wcag-act-rules"), "content-assets/wcag-act-rules/testcases.json")));
    return list.testcases.flatMap((test) => {
      const needs = Object.entries(test.ruleAccessibilityRequirements ?? {}).filter(([key]) => /^wcag2\d:/.test(key));
      // Only rules a page must meet for WCAG 2.2 AA.
      if (!needs.some(([key, value]) => value.forConformance && required.has(key.slice(7)))) return [];
      if (test.expected === "inapplicable") return [];
      return [{ id: `${test.ruleId}/${test.testcaseId.slice(0, 8)}`, title: test.ruleName, sc: needs.map(([key]) => key.slice(7)),
        faulty: test.expected === "failed", url: `${origin}/WAI/content-assets/wcag-act-rules/${test.relativePath}`}];
    });
  },
  async gds() {
    await repository("gds", "alphagov/accessibility-tool-audit");
    const plain = (text) => text.toLowerCase().replace(/[^a-z0-9]/g, "");
    const files = new Map(readdirSync(join(cache, "gds/tests")).map((name) => [plain(name.slice(0, -5)), name]));
    return Object.entries(JSON.parse(readFileSync(join(cache, "gds/tests.json")))).flatMap(([group, tests]) =>
      Object.entries(tests).map(([title, test]) => {
        const example = /<a href="(example-pages\/[^"]+)"/.exec(test.example ?? "")?.[1];
        const file = "tests/" + files.get(plain(group + title));
        return { id: title, title, group, sc: [], faulty: true, url: `${origin}/gds/${encodeURI(example ?? file)}` };
      }));
  },
  async own() {
    return pages.flatMap((page) => ["bad", "good"].map((kind) => ({
      id: `${page.id}/${kind}`, title: page.title, group: page.group, sc: [page.sc], faulty: kind === "bad", url: `${origin}/own/${page.id}/${kind}`,
    })));
  },
};
const wanted = process.argv.slice(2);
const log = console.log;
console.log = console.info = console.warn = console.debug = () => {};
for (const suite of wanted.length ? wanted : Object.keys(suites)) {
  const tests = await suites[suite]();
  const scanner = new AccessibilityScanner();
  const results = [];
  const queue = tests.entries();
  const started = Date.now();
  const short = (list) => list.map((v) => ({
    id: v.id, sc: v.tags.filter((tag) => /^wcag\d{3,4}$/.test(tag)).map((tag) => `${tag[4]}.${tag[5]}.${tag.slice(6)}`),
    best: v.tags.includes("best-practice"), targets: v.nodes.slice(0, 5).map((node) => String(node.target)),
  }));
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (const [index, test] of queue) {
      for (let attempt = 1; ; attempt++) try {
        // The same options a website scan uses, with "Test hidden states" on.
        const result = await scanner.scan(test.url, `bench-${suite}-${index}`, {
          tags: [...standards["wcag22-aa"].tags, "best-practice"], screenshot: false, scanStates: true, timeout: 20_000,
        });
        results.push({ ...test, found: short(result.violations), check: short(result.possibleViolations), attempt });
        break;
      } catch (error) {
        // The queue retries a failed scan too.
        if (attempt < 2 && /closed|browser context/.test(error.message)) continue;
        results.push({ ...test, error: error.message.split("\n")[0] });
        break;
      }
    }
  }));
  await scanner.close();
  writeFileSync(join(cache, `${suite}.json`), JSON.stringify(results, null, 1));
  log(`${suite}: ${results.length} pages in ${Math.round((Date.now() - started) / 1000)}s, ${results.filter((r) => r.error).length} could not be scanned`);
}
server.close();
process.exit(0);
