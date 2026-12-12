# Beacon

Beacon scans a page with Playwright and axe, saves screenshots and violations, and ranks issues. The Next.js app and both BullMQ workers run on the host. Docker Compose runs PostgreSQL and Redis on loopback.

## Local development

Use Node 22 or 24, Corepack with pnpm 9, Docker Compose, and the [Hush CLI](https://github.com/devayu/hush/blob/main/docs/INTEGRATION.md). From the repository root, log in once with a token for `beacon/dev` from [Hush](https://hush.offspace.studio). Paste the token into the hidden prompt.

```sh
hush login --api https://hush-api.offspace.studio
hush whoami
pnpm install --frozen-lockfile
hush run -- pnpm setup:local
hush run -- pnpm dev
```

Setup starts the containers, waits for health checks, applies the Prisma schema to the local database, and installs Chromium. Re-run setup after stopping the containers or changing the schema. With the containers running, only the last command is needed. Restart the workers after changing their TypeScript source.

Open [Beacon](http://localhost:3001/sign-up), create a local account, and register a page you control. To try the included page with deliberate accessibility problems, register `http://localhost:3001/demo`. Open the page and choose **Scan page**. Findings appear as numbered pins on the capture; pages scanned before element positions were recorded need a **Rescan** to show pins. Scans are manual. The schedule selector previews cron expressions.

Use this setup on a trusted development machine. The scanner can reach services accessible from its host. Keep the development app private.

## Configuration

The repository's `.hush.json` selects the development environment and lists required keys. Hush injects values at runtime. No dotenv file is needed. Use `hush ls` for key names and `hush set KEY` for a hidden editing prompt. Restart with `hush run --refresh -- pnpm dev` after changes.

| Required key | Development setting |
| --- | --- |
| `DATABASE_URL` | PostgreSQL user and database `beacon` at `127.0.0.1:55432`. Setup reads the password from the URL to initialize the Docker volume. |
| `BETTER_AUTH_SECRET` | Random signing secret shared across web restarts |
| `BETTER_AUTH_URL` | `http://localhost:3001` |
| `UPSTASH_REDIS_URL` | `redis://127.0.0.1:56379`. Use `rediss://` for TLS. |
| `REDIS_SCAN_QUEUE_ID` | Queue shared by the web app and scanner |
| `REDIS_AI_QUEUE_ID` | Separate queue shared by the scanner and scoring worker |

Changing the database URL password in Hush does not change the password inside an existing PostgreSQL volume.

Without provider keys, the scoring worker estimates priority using axe findings and the scanner stores PNGs in `apps/scanner-engine/accessibility-reports/screenshots`. The web app serves them through an authenticated route on the same filesystem. Adding `GEMINI_API_KEY` or `OPENAI_API_KEY` enables external analysis of violations, with Gemini taking precedence. Adding `UPLOADTHING_TOKEN` enables external screenshot uploads with public URLs.

## Checks

Run lint, type checks and the production build with the dev server stopped. Both Next.js modes use the same build directory.

```sh
pnpm lint
pnpm check-types
hush run -- pnpm build
```

With the local stack running and optional providers unset, run `hush run -- pnpm smoke` in a second terminal. This creates a temporary account, tests sign-up, sign-out and sign-in, scans two local fixtures, checks pins, deep links and J/K navigation in the Lens report, verifies screenshot access, and removes test records and screenshots. Set `SMOKE_SHOTS=<dir>` to also scan `/demo` and save desktop and mobile screenshots.

Stop the app with Ctrl+C. To stop the containers while keeping database data, run `docker stop beacon-postgres-1 beacon-redis-1`.
