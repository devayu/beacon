// Runs the screen reader worker against the local stack: pnpm screen-reader
import { execFileSync, spawn } from "node:child_process";

if (new URL(process.env.DATABASE_URL).host !== "127.0.0.1:55432")
  throw new Error("pnpm screen-reader only supports Beacon's local Docker database.");

const image = "beacon-screen-reader:dev";
execFileSync("docker", ["build", "-f", "screen-reader.Dockerfile", "-t", image, "."], { stdio: "inherit" });

// Passed by name, so no value shows up in the process list. On the Mac's own
// network, so it reaches the local database and pages served from localhost.
const settings = ["DATABASE_URL", "UPSTASH_REDIS_URL", "REDIS_SCAN_QUEUE_ID", "REDIS_AI_QUEUE_ID", "BEACON_VAULT_KEY"];
const run = spawn(
  "docker",
  ["run", "--rm", "--name", "beacon-screen-reader", "--network", "host", "--shm-size=512m", "-e", "NODE_ENV=development",
    ...settings.filter((name) => process.env[name]).flatMap((name) => ["-e", name]), image],
  { stdio: "inherit" },
);
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => run.kill(signal));
run.on("exit", (code) => process.exit(code ?? 1));
