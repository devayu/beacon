// Runs inside the screen reader's container, on the same code as the worker.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { pages, render } from "/bench/pages.mjs";

const load = createRequire("/app/apps/scanner-engine/package.json");
const { spokenChecks } = load("@beacon/core");
const { BrowserManager } = load("./build/utils/browser.js");
const { listenTo } = load("./build/screen-reader/listen.js");
const { ScreenReader } = load("./build/screen-reader/orca.js");

const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif" };
createServer((request, response) => {
  const path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
  try {
    let body;
    if (path.startsWith("/own/")) {
      const [, , id, kind] = path.split("/");
      body = render(pages.find((page) => page.id === id), kind);
    } else if (path.startsWith("/WAI/content-assets/wcag-act-rules/")) body = readFileSync(join("/cache/w3c", path.slice(4)));
    else if (path.startsWith("/gds/")) body = readFileSync(join("/cache", path));
    else throw new Error("missing");
    response.setHeader("content-type", types[extname(path)] ?? "text/html; charset=utf-8");
    response.end(body);
  } catch {
    response.writeHead(404).end();
  }
}).listen(8080);

const reader = new ScreenReader();
const browsers = new BrowserManager(true);
await reader.start();

async function check(test) {
  const url = test.path.startsWith("http") ? test.path : "http://127.0.0.1:8080" + test.path;
  const options = { viewport: { width: 1280, height: 900 }, timeout: 20_000 };
  const { context, page } = await browsers.createContext(options);
  page.setDefaultTimeout(10_000);
  try {
    const { findings, ...rest } = await listenTo(reader, context, page, { open: () => browsers.setupPage(page, context, url, options), press: true });
    return { ...test, ...rest, found: findings.map((f) => ({ ...f, sc: spokenChecks[f.kind].criterion, what: spokenChecks[f.kind].title })) };
  } finally {
    await browsers.closeContext(context);
  }
}

const [shard, of] = process.env.SHARD.split("/").map(Number);
const results = [];
for (const [i, test] of JSON.parse(readFileSync("/out/tests.json")).entries()) {
  if (i % of !== shard) continue;
  const started = Date.now();
  let result, restarted;
  for (let attempt = 0; attempt < 2 && !result?.phrases; attempt++)
    result = await check(test).catch(async (error) => {
      restarted ??= String(error.message).split("\n")[0];
      await browsers.closeBrowser();
      await reader.restart();
      return { ...test, error: restarted };
    });
  results.push({ ...result, restarted, ms: Date.now() - started });
  writeFileSync(`/out/${shard}.json`, JSON.stringify(results));
}
process.exit(0);
