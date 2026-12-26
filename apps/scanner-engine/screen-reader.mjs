// Checks the screen reader worker end to end against a throwaway site:
// "hush run -- pnpm --filter scanner-engine test:screen-reader", with the
// local stack and "pnpm screen-reader" running.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import db from "@beacon/db";
import vault from "@beacon/core/build/vault.js";

const { prisma, queueScans, scanPlanSelect } = db;
const { scopes, seal } = vault;
assert.equal(new URL(process.env.DATABASE_URL).host, "127.0.0.1:55432", "only runs against the local database");

const page = `<main><h1>Shop</h1>
<p style="font-weight:700;font-size:26px">Opening times</p><p>We open at nine every day of the week, and close late on Fridays.</p>
<p class="balance">Balance 4821 rupees</p><p>Signed in as ada@example.test.</p>
<button onclick="fetch('/api/like',{method:'POST'}).catch(()=>{})">Like</button>
<button onclick="navigator.sendBeacon('/api/track')">Track me</button>
<button onclick="location.href='/leave'">Tour</button>
<button onclick="window.open('/popup')">Preview</button>
<button onclick="fetch('/api/logout')">Log out</button>
<button onclick="fetch('/api/pay')">Pay now</button>
<button onclick="document.querySelector('#saved').textContent='Your list was saved'">Save list</button><p id="saved"></p>
<form action="/api/subscribe"><label for="e">Email</label><input id="e" name="e" type="email" value="typed-value"><button>Subscribe</button></form>
</main>`;
const requests = [];
const fixture = createServer((request, response) => {
  requests.push({ path: new URL(request.url, "http://x").pathname, staging: request.headers["x-staging"] });
  response.setHeader("content-type", "text/html; charset=utf-8");
  response.end(`<!doctype html><html lang="en"><title>Fixture</title>${page}</html>`);
}).listen(0, "127.0.0.1");
await once(fixture, "listening");
const origin = `http://127.0.0.1:${fixture.address().port}`;

const userId = randomUUID();
const organizationId = randomUUID();
await prisma.user.create({ data: { id: userId, name: "Reader Test", email: `reader-${userId}@example.test` } });
await prisma.organization.create({ data: { id: organizationId, name: "Reader Test", members: { create: { userId, role: "OWNER" } } } });
try {
  const project = await prisma.project.create({ data: { userId, organizationId, host: new URL(origin).host, scanStates: true } });
  const environmentId = randomUUID();
  await prisma.environment.create({
    data: {
      id: environmentId, projectId: project.id, name: "Staging", kind: "STAGING", baseUrl: origin, maskSelectors: [".balance"],
      headers: seal(JSON.stringify({ "x-staging": "yes" }), scopes.headers(environmentId)),
    },
  });
  const read = async (path) => {
    const route = await prisma.route.create({ data: { userId, projectId: project.id, url: origin + path, viewports: ["desktop", "mobile"] }, select: scanPlanSelect });
    const scans = await prisma.$transaction((tx) => queueScans(tx, [route], { userId, trigger: "MANUAL", environmentId }));
    const wanted = scans.find((scan) => scan.viewport === "desktop").id;
    for (let i = 0; i < 400; i++) {
      const rows = await prisma.screenReaderCheck.findMany({ where: { scanJobId: { in: scans.map((scan) => scan.id) } } });
      if (rows.some((row) => /COMPLETED|FAILED/.test(row.status))) {
        assert.deepEqual(rows.map((row) => row.scanJobId), [wanted], "only the desktop size is read");
        assert.equal(rows[0].status, "COMPLETED", rows[0].error ?? "");
        return rows[0].result;
      }
      await new Promise((done) => setTimeout(done, 250));
    }
    throw new Error("Nothing was read. Is pnpm screen-reader running?");
  };

  const pressed = await read("/pressed");
  assert(pressed.phrases.includes("Shop") && pressed.controls.length === pressed.controlCount);
  assert(!/4821|ada@example|typed-value/.test(JSON.stringify(pressed)), "personal details are never kept");
  assert(/\[email\]/.test(JSON.stringify(pressed.phrases)));
  const kinds = pressed.findings.map((finding) => finding.kind);
  assert.deepEqual(kinds.sort(), ["heading", "message"], JSON.stringify(pressed.findings));
  assert(pressed.pressed);
  const said = (stop) => pressed.phrases.slice(stop.from, pressed.stops[pressed.stops.indexOf(stop) + 1]?.from);
  const [title] = pressed.stops;
  assert(said(title).includes("Shop") && title.box[2] > 40 && title.box[3] > 20, JSON.stringify(title));
  assert.equal(pressed.lang, "en");
  assert(pressed.stops.every((stop, i) => !i || stop.from > pressed.stops[i - 1].from), "stops follow the reading");
  const heading = pressed.findings.find((finding) => finding.kind === "heading");
  assert(said(pressed.stops[heading.stop]).includes("Opening times"));
  // What only showed up after a press is placed at its button.
  const message = pressed.findings.find((finding) => finding.kind === "message");
  assert(said(pressed.stops[message.stop]).includes("Save list"));
  assert(said(pressed.stops.at(-1)).includes("Subscribe") && pressed.phrases.includes("entry"), "fields are heard where they are");
  console.log("Reading, findings and masking passed");

  assert.deepEqual([...new Set(requests.map((request) => request.path))].filter((path) => !/^\/(pressed|favicon.ico)$/.test(path)), [], "pressing reached the site");
  assert(requests.filter((request) => request.path === "/pressed").every((request) => request.staging === "yes"));
  console.log("Nothing was sent, saved, opened or left");

  await prisma.project.update({ where: { id: project.id }, data: { scanStates: false } });
  const quiet = await read("/quiet");
  assert(!quiet.pressed && quiet.controls.length === pressed.controls.length);
  assert.deepEqual(quiet.findings.map((finding) => finding.kind), ["heading"]);
  console.log("No buttons pressed unless the website allows it");
} finally {
  const captures = await prisma.$queryRaw`
    SELECT unnest(ARRAY["screenshotUrl", "thumbnailUrl", "violationsScreenshotUrl"]) AS url FROM scan_job WHERE "userId" = ${userId}`;
  await prisma.pendingCaptureDeletion.createMany({ data: captures.filter(({ url }) => url), skipDuplicates: true });
  await prisma.scanJob.deleteMany({ where: { userId } });
  await prisma.route.deleteMany({ where: { userId } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
  fixture.close();
}
