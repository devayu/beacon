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

Setup starts the containers, waits for health checks, applies the Prisma schema to the local database, and installs Chromium. Re-run setup after stopping the containers or changing the schema. With the containers running, only the last command is needed. To hear pages read by a screen reader as well, run `pnpm screen-reader` in another terminal. The first run builds its image, which takes a few minutes. Restart the workers after changing their TypeScript source.

Open [Beacon](http://localhost:3001/sign-up), create an account and choose **Add website**. Enter a site, a page or an XML sitemap URL you control and choose **Find pages**. For a local example with deliberate accessibility problems, try `http://localhost:3001/demo`. Select the paths you want, then choose **Add & scan** or **Add only**. Findings appear as numbered pins on each page’s capture.

### Free scan without an account

A visitor can scan one public page from the landing page. Beacon creates a temporary guest user only when they press **Scan page**, and the report at `/scan/<id>` opens only in that browser. Signing up or in moves the page and report into the account, or merges it with the same page if the account already has it. Otherwise the scanner worker deletes the guest, report and captures after 24 hours. A failed scan does not use up the free one.

Limits per 24 hours: 5 scans and 20 attempts per network, 10 scans per site, and 200 in total. Set `GUEST_SCAN_LIMIT` to change the total, or to `0` to turn free scans off. Network addresses are stored only as keyed hashes. Account scans are always queued ahead of free ones. The guest session cannot open the workspace or any of its actions.

### Workspaces and websites

Every account starts with its own workspace. A workspace holds websites, and a website holds pages, one website per host including non-default ports. The navigation lists websites with their pages as a tree. Each website has nine sections: Overview, Routes, Environments, Issues, Scans, Journeys, Assessments, Monitoring and Settings.

| Area | What it does |
| --- | --- |
| Routes | Pages from the sitemap, a crawl, a typed path or a pasted list. Group them, mark some as high priority, pause, archive or scan several at once. |
| Environments | Staging and other addresses with their own headers and variables, and test profiles that sign in before a scan. Secrets are encrypted with `BEACON_VAULT_KEY`. |
| Issues | One entry per rule, page and screen size that lives across scans. Assign it, set a due date, comment, accept the risk with a reason, or send it to a tracker. Beacon resolves it when a later scan no longer finds it, and reopens it if it comes back. |
| Journeys | A list of allowed steps through several pages, with a scan at the states you choose. Paste a Chrome Recorder or Playwright recording to start from one. Recordings are read, never run. Watch a run as it happens and replay it: every step keeps a picture, for the newest 10 runs. What a step types is covered. |
| Assessments | Manual keyboard, screen reader and WCAG checks with notes, evidence and a sign-off. |
| Monitoring | Schedules, the quality gate and alerts. |
| Reports | Executive, technical, WCAG, regression and comparison reports. Share one with a link that expires, or email it on a schedule. |

The roles are owner, admin, developer, auditor and viewer. A member can be limited to chosen websites. Invitations work for seven days and only for the invited address.

Beacon checks saved sitemaps, declarations in `robots.txt` and common sitemap paths. It reads same-origin XML, nested indexes and gzip files, and follows links when there is no sitemap. A lookup is bounded to 10 seconds of discovery after the initial URL check, 32 documents, 8 MiB per sitemap and 10,000 unique pages. For a partial list, enter a smaller sitemap URL. Selections expire after 30 minutes. Add up to 100 pages per batch.

**Monitor selected pages** enables recurring scans. Times are UTC. Leave the scanner worker, database and Redis running. After downtime, the worker picks up pending imports and runs an overdue schedule once. It monitors only the selected URLs, so new sitemap entries need to be selected explicitly. **Pause** in a website's Monitoring section stops future scheduled runs. Manual scans still work, and resuming skips missed runs.

Use **Pause scan** on a page card or report to pause a single run. The current browser operation or AI request may finish before the worker stops. **Resume scan** continues the same history entry, reusing a saved capture or starting the capture again if it was interrupted. Scheduled runs for that page are skipped while its scan is paused.

To delete a website or page, type `Yes I want to delete this website` or `Yes I want to delete this page` exactly as shown. Beacon permanently removes its schedules, scans, issues and findings, and the scanner worker removes stored screenshots in the background. Archive it instead to keep the history.

### CI and the API

Create a key in **Integrations**. It can read and start scans, or only read, for every website or one. The command line is a single file served by Beacon with no dependencies.

```sh
curl -fsSL "$BEACON_URL/beacon.mjs" -o beacon.mjs
BEACON_API_KEY=… node beacon.mjs scan --website example.com
```

It exits with 0 when the quality gate passes, 1 when it fails and 2 when the scan couldn't finish. `--base-url` scans a preview deployment. Its address must be approved in the website's environments. A preview is compared with the live page and never changes the live page's report or issues. `node beacon.mjs --help` lists the other options. The composite action in `.github/actions/beacon` runs the same command in GitHub Actions.

The API lives under `/api/v1` with the key as a bearer token: `GET /websites`, `GET` and `POST /scans`, `GET /scans/<id>`, `GET /runs/<id>` and `GET /issues`.

Use this setup on a trusted development machine. The scanner can reach services accessible from its host. Keep the development app private.

## Configuration

The repository's `.hush.json` selects the development environment and lists required keys. Hush injects values at runtime. No dotenv file is needed. Use `hush ls` for key names and `hush set KEY` for a hidden editing prompt. Restart with `hush run --refresh -- pnpm dev` after changes.

| Required key | Development setting |
| --- | --- |
| `DATABASE_URL` | PostgreSQL user and database `beacon` at `127.0.0.1:55432`. Setup reads the password from the URL to initialize the Docker volume. |
| `BETTER_AUTH_SECRET` | Random signing secret shared across web restarts |
| `BETTER_AUTH_URL` | `http://localhost:3001` |
| `UPSTASH_REDIS_URL` | `redis://127.0.0.1:56379`. Use `rediss://` for TLS. |
| `REDIS_SCAN_QUEUE_ID` | Queue for the scanner and its dispatch loop |
| `REDIS_AI_QUEUE_ID` | Separate queue shared by the scanner and scoring worker |

Optional web keys. A sign-in button or the bot check appears once both of its keys are set.

| Optional keys | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. Redirect URI: `<BETTER_AUTH_URL>/api/auth/callback/google` |
| `GITHUB_CLIENT_ID`, `GITHUB_OAUTH_SECRET` | GitHub sign-in. Callback URL: `<BETTER_AUTH_URL>/api/auth/callback/github`. GitHub allows one per OAuth app, so use a separate app for development. |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile check on the free scan |
| `GUEST_SCAN_LIMIT` | Total free scans per 24 hours. Defaults to 200. |

These keys turn on the rest of the workspace. Everything else works without them.

| Optional keys | Purpose |
| --- | --- |
| `BEACON_VAULT_KEY` | Encrypts test accounts, headers and integration tokens. At least 32 characters. Development derives one from the database address. Production needs its own, and refuses to store secrets without it. Losing or changing it makes stored secrets unreadable. |
| `RESEND_API_KEY`, `BEACON_EMAIL_FROM` | Email for invitations, alerts and scheduled reports, sent through Resend. Without them, copy the invitation link yourself. |
| `BEACON_URL` | Address used in links the workers send. Defaults to `BETTER_AUTH_URL`. |
| `PADDLE_API_KEY`, `PADDLE_CLIENT_TOKEN`, `PADDLE_WEBHOOK_SECRET`, `PADDLE_PRICE_PRO`, `PADDLE_PRICE_TEAM` | Paid plans. Plan limits apply only when all five are set. Set the API key, then run `hush run -- node scripts/setup-paddle.mjs` to create the rest. Add `--webhook https://<host>` for a public server. Locally, `pnpm paddle:listen` passes sandbox events to the app. |
| `ELEVENLABS_API_KEY` | A human voice for **Hear this page**. The key needs Text to Speech only. Audio is made when someone presses play and saved, so replays are free. Only text from public pages is sent. Pages scanned with a test account, on an environment or on a preview address use the computer's own voice. |
| `VOICE_DAILY_CHARACTERS` | How many new characters the human voice may read per 24 hours. Defaults to 50,000, about $2. After that, the computer's voice takes over. |

Changing the database URL password in Hush does not change the password inside an existing PostgreSQL volume.

Without provider keys, the scoring worker estimates priority using axe findings and the scanner stores full-resolution lossless WebP or PNG captures and 480 × 300 WebP previews in `apps/scanner-engine/accessibility-reports/screenshots`. The web app serves them through an authenticated route on the same filesystem. Adding `GEMINI_API_KEY` or `OPENAI_API_KEY` enables external analysis of violations, with Gemini taking precedence. Adding `UPLOADTHING_TOKEN` enables external screenshot uploads with public URLs.

## Production

The Next.js 16 web app runs on Vercel at https://beacon.offspace.studio. The project root is `apps/web`. Install from the repository root with `pnpm install --frozen-lockfile` and build with `pnpm exec turbo run build --filter=web`. Cloudflare hosts the DNS-only CNAME to Vercel.

Railway builds three services. Two come from the root Dockerfile. Set `BEACON_WORKER` to `scanner-engine` or `ai-engine` respectively. Both start with `node build/index.js` in the worker directory. Keep both workers running.

The third reads pages with Orca, a real screen reader. Set `RAILWAY_DOCKERFILE_PATH` to `screen-reader.Dockerfile` and give it the scanner's database, Redis, queue and vault variables. It needs about 1 GB of memory and reads one page at a time, so add replicas to read more at once. It is optional: scans never wait for it, and while it is off, new reports have no Screen reader section. It never sends forms, blocks every request that would write to the site, and presses buttons only on websites with **Test hidden states** on.
The web app persists manual and scheduled runs and temporary sitemap selections in PostgreSQL. The scanner dispatches jobs over private Redis, so Vercel does not need a Redis connection. In production the browser connects through a local proxy that rejects non-public destinations. Configure UploadThing for screenshots because the hosts do not share a filesystem.

Use the Hush project `beacon` and environment `prod` as the production source of truth. Keep the default development login separate. Supply a scoped `HUSH_TOKEN` to the CLI through a secure environment. Sync only the keys each service needs when rotating secrets and redeploy the affected services. A change in Hush alone does not restart running services.

| Target | Hush keys |
| --- | --- |
| Vercel production | `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, and the optional web and workspace keys above |
| Railway scanner | `DATABASE_URL`, `UPSTASH_REDIS_URL`, `REDIS_SCAN_QUEUE_ID`, `REDIS_AI_QUEUE_ID`, `UPLOADTHING_TOKEN`, `BEACON_URL`, `BEACON_VAULT_KEY` (the same value as Vercel), `RESEND_API_KEY`, `BEACON_EMAIL_FROM` |
| Railway scoring | `DATABASE_URL`, `UPSTASH_REDIS_URL`, `REDIS_AI_QUEUE_ID`, `GEMINI_API_KEY` |

Copy the Vercel keys with `hush push vercel -e prod`, using a Vercel token and a read-only Hush token for `beacon/prod`. It sends only the keys listed under `push.vercel` in `.hush.json`. The push stops if a listed key is missing in Hush, so set `BEACON_VAULT_KEY` in `beacon/prod` before the next one, and add the other optional keys to the list once they have values. Try `--dry-run` first, then redeploy. Railway keys are still set by hand.

### Self-hosted

`web.Dockerfile` runs the web app outside Vercel, on port 3000. It needs the Vercel keys above when the container starts, not when it builds. The workers use the root Dockerfile as on Railway. Put a reverse proxy in front that sets `X-Real-IP` itself, because the free scan limits rely on it. Start the workers against a database only when it is the live one: they run every due schedule they find.

For schema changes, review the production diff before deployment. Run `hush run -p beacon -e prod -- pnpm --filter @beacon/db db:push` to apply it. It also gives each existing account a workspace and moves its websites in.

The change that introduces workspaces is not purely additive. It drops the foreign key `route_projectId_userId_fkey` and the unique indexes `project_id_userId_key` and `project_userId_host_key`. No rows are removed. Back up the database and stop both workers first, then deploy the web app and workers together.

 Use the local setup command only for development.

## Checks

Run lint, type checks and the production build from the repository root.

```sh
pnpm lint
pnpm check-types
pnpm --filter @beacon/core test
hush run -- pnpm build
```

With the local stack running and optional providers unset, run `hush run -- pnpm smoke` in a second terminal. Two browser tests run at the same time. One covers accounts, sitemap import, the Lens report, monitoring, pausing, deletion and isolation between accounts. The other covers the navigation, issue triage, journeys, assessments, reports and sharing, invitations and roles, and API keys. Both create temporary accounts and remove their records and screenshots. Set `SMOKE_SHOTS=<dir>` to also scan `/demo` and save desktop and mobile screenshots.

`hush run -- pnpm --filter scanner-engine test:platform` checks the workers against local fixtures: screen sizes, sign-in profiles, the issue lifecycle, trackers, CI results, previews, alerts, journeys and signed webhooks.

Stop the app with Ctrl+C. To stop the containers while keeping database data, run `docker stop beacon-postgres-1 beacon-redis-1`.
