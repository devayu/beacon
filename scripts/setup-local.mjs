import { execFileSync } from "node:child_process";

const db = new URL(process.env.DATABASE_URL);
if (
  db.protocol !== "postgresql:" ||
  db.host !== "127.0.0.1:55432" ||
  db.pathname !== "/beacon" ||
  db.username !== "beacon" ||
  !db.password ||
  db.search ||
  db.hash
) {
  throw new Error("setup:local only supports Beacon's local Docker database.");
}

execFileSync("docker", ["compose", "up", "-d", "--wait"], {
  stdio: "inherit",
  env: { ...process.env, POSTGRES_PASSWORD: decodeURIComponent(db.password) },
});
execFileSync("pnpm", ["--filter", "@beacon/db", "db:push"], {
  stdio: "inherit",
});
execFileSync(
  "pnpm",
  [
    "--filter",
    "scanner-engine",
    "exec",
    "playwright",
    "install",
    "chromium",
    "--only-shell",
  ],
  { stdio: "inherit" }
);
