#!/usr/bin/env node
// Beacon's command line. One file, no dependencies, Node 20 or newer.
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

const help = `Usage: node beacon.mjs scan [options]

Scans a website and fails when it adds more problems than its quality gate allows.

  --website <host>       Website in Beacon. Optional when the key has only one
  --page <path>          Scan only this page. Repeat for more
  --base-url <url>       Scan a preview deployment instead of the live website
  --environment <name>   Environment to scan in
  --critical <n>         New critical findings allowed. Also --serious, --moderate, --minor
  --min-score <n>        Lowest health score allowed
  --label <text>         Name for this run
  --commit <sha>         Commit to report on. Found automatically in GitHub and GitLab
  --ref <name>           Branch. Found automatically in GitHub and GitLab
  --deploy               Mark the run as a deployment
  --json <file>          Save the result
  --timeout <minutes>    Give up after this long. Default 20
  --no-wait              Start the scans and don't wait for the result

Set BEACON_API_KEY and BEACON_URL.
Exit codes: 0 passed, 1 failed the quality gate, 2 couldn't finish.`;

class Stop extends Error {}
const env = process.env;

function options() {
  const text = { type: "string" };
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        website: text, page: { type: "string", multiple: true }, "base-url": text, environment: text,
        critical: text, serious: text, moderate: text, minor: text, "min-score": text,
        label: text, commit: text, ref: text, deploy: { type: "boolean" }, json: text,
        timeout: text, "no-wait": { type: "boolean" }, help: { type: "boolean", short: "h" },
      },
    });
  } catch (error) {
    throw new Stop(error.message);
  }
}

function headCommit() {
  // On a pull request GITHUB_SHA is a merge commit nobody sees.
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    if (event.pull_request?.head?.sha) return event.pull_request.head.sha;
  } catch {}
  return env.GITHUB_SHA || env.CI_COMMIT_SHA;
}

async function call(path, body) {
  for (let attempt = 0; ; attempt++) {
    let response;
    try {
      response = await fetch(new URL(path, env.BEACON_URL), {
        method: body ? "POST" : "GET",
        headers: { Authorization: "Bearer " + env.BEACON_API_KEY, "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
        redirect: "error",
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      // Starting twice would scan twice, so only reads are tried again.
      if (body || attempt >= 4) throw new Stop(`Couldn't reach Beacon: ${error.cause?.message ?? error.message}`);
      await sleep(2 ** attempt);
      continue;
    }
    const result = await response.json().catch(() => ({}));
    if (response.ok) return result;
    const retry = response.status === 429 || (!body && response.status >= 500);
    if (!retry || attempt >= 4) throw new Stop(result.error ?? `Beacon answered ${response.status}`);
    await sleep(Math.min(60, Number(response.headers.get("retry-after")) || 2 ** attempt));
  }
}
const sleep = (seconds) => new Promise((done) => setTimeout(done, seconds * 1000));

function whole(values, name) {
  if (values[name] === undefined) return undefined;
  if (!/^\d+$/.test(values[name])) throw new Stop(`--${name} needs a whole number.`);
  return Number(values[name]);
}

async function main() {
  const { values, positionals } = options();
  if (values.help || !positionals.length) return void console.log(help);
  if (positionals.length > 1 || positionals[0] !== "scan") throw new Stop(`Unknown command: ${positionals.join(" ")}\n\n${help}`);
  if (!env.BEACON_API_KEY || !env.BEACON_URL) throw new Stop("Set BEACON_API_KEY and BEACON_URL.");
  if (!URL.canParse(env.BEACON_URL)) throw new Stop("BEACON_URL must be a full address, like https://beacon.example.com.");
  const minutes = whole(values, "timeout") ?? 20;
  const policy = Object.fromEntries(
    [["critical", "critical"], ["serious", "serious"], ["moderate", "moderate"], ["minor", "minor"], ["min-score", "minScore"]]
      .map(([flag, key]) => [key, whole(values, flag)])
      .filter(([, value]) => value !== undefined),
  );
  const started = await call("/api/v1/scans", {
    website: values.website, pages: values.page, baseUrl: values["base-url"], environment: values.environment,
    label: values.label, deploy: values.deploy,
    commit: values.commit ?? headCommit(),
    ref: values.ref ?? (env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME || env.CI_COMMIT_REF_NAME || undefined),
    policy: Object.keys(policy).length ? policy : undefined,
  });
  console.log(`Started ${started.scans.length} ${started.scans.length === 1 ? "scan" : "scans"}: ${started.link}`);
  if (values["no-wait"]) return;

  const until = Date.now() + minutes * 60_000;
  let run;
  let shown = -1;
  for (;;) {
    run = await call("/api/v1/runs/" + started.id);
    if (run.status === "finished") break;
    if (run.progress.done !== shown) console.log(`${(shown = run.progress.done)} of ${run.progress.total} done`);
    if (Date.now() > until) throw new Stop(`Not finished after ${minutes} minutes. See ${started.link}`);
    await sleep(5);
  }
  if (values.json) writeFileSync(values.json, JSON.stringify(run, null, 2) + "\n");

  const found = Object.entries(run.added ?? {}).filter(([, count]) => count);
  const summary = [
    run.passed ? "Beacon: passed" : "Beacon: failed",
    `Health score ${run.score ?? "unknown"}`,
    found.length ? "New: " + found.map(([impact, count]) => `${count} ${impact.toLowerCase()}`).join(", ") : "Nothing new",
    ...(run.reasons ?? []),
    ...(run.pages ?? []).filter((page) => page.status !== "COMPLETED").map((page) => `${page.url}: ${page.error ?? page.status}`),
    started.link,
  ];
  console.log("\n" + summary.join("\n"));
  if (env.GITHUB_STEP_SUMMARY)
    appendFileSync(env.GITHUB_STEP_SUMMARY, `### ${summary[0]}\n\n${summary.slice(1).map((line) => "- " + line).join("\n")}\n`);
  process.exitCode = run.passed ? 0 : 1;
}

main().catch((error) => {
  console.error(error instanceof Stop ? error.message : error);
  process.exitCode = 2;
});
