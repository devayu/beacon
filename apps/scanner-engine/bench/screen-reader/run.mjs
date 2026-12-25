// Opens the test pages with a real screen reader and reports where what it
// says doesn't match what the page shows. Needs Docker, and bench/run.mjs first.
//   node bench/screen-reader/run.mjs [own|gds|w3c|https://…] …
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, chmodSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url)), bench = dirname(here), cache = join(bench, "../.bench-cache");
const image = "beacon-screen-reader";
execFileSync("docker", ["build", "-q", "-t", image, here], { stdio: ["ignore", "ignore", "inherit"] });

const args = process.argv.slice(2), sites = args.filter((arg) => /^https?:/.test(arg)), suites = args.filter((arg) => !/^https?:/.test(arg));
const jobs = (suites.length || sites.length ? suites : ["own", "gds", "w3c"]).map((name) => {
  const file = join(cache, `${name}.json`);
  if (!existsSync(file)) throw new Error(`Run node bench/run.mjs ${name} first`);
  return [name, JSON.parse(readFileSync(file)).map(({ id, title, sc, faulty, group, url }) => ({ id, title, sc, faulty, group, path: decodeURIComponent(new URL(url).pathname) }))
    // On W3C pages, only count reports where there's no fault to find.
    .filter((test) => name !== "w3c" || !test.faulty)];
});
if (sites.length) jobs.push(["sites", sites.map((url) => ({ id: url, sc: [], path: url }))]);

for (const [name, tests] of jobs) {
  mkdirSync(join(cache, "spoken"), { recursive: true });
  const out = mkdtempSync(join(cache, "spoken", `${name}-`)), shards = Math.min(8, Math.ceil(tests.length / 3)), started = Date.now();
  chmodSync(out, 0o777);
  writeFileSync(join(out, "tests.json"), JSON.stringify(tests));
  // Each container has its own screen and its own Orca.
  await Promise.all(Array.from({ length: shards }, (_, shard) => new Promise((done) => {
    spawn("docker", ["run", "--rm", "--init", "--shm-size=512m", "-e", `SHARD=${shard}/${shards}`, "-v", `${bench}:/bench:ro`, "-v", `${cache}:/cache:ro`, "-v", `${out}:/out`,
      image, "timeout", "900", "/bench/screen-reader/start.sh", "/bench/screen-reader/listen.mjs"], { stdio: "ignore" }).on("exit", done);
  })));
  const results = Array.from({ length: shards }, (_, shard) => join(out, `${shard}.json`)).filter(existsSync).flatMap((file) => JSON.parse(readFileSync(file)));
  writeFileSync(join(cache, `${name}-spoken.json`), JSON.stringify(results, null, 1));
  const broken = tests.length - results.filter((result) => !result.error).length;
  console.log(`\n${name}: ${tests.length} pages in ${Math.round((Date.now() - started) / 1000)}s, ${broken} could not be read, ${results.filter((result) => result.found?.length).length} with something to report`);
  for (const result of results) for (const fault of result.found ?? []) console.log(`  ${result.id}: ${fault.what} (${fault.sc}): ${fault.where}`);
}
