// Checks the workers end to end against a throwaway site:
// "hush run -- pnpm test:platform", with the local stack running.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import sharp from "sharp";
import db from "@beacon/db";
import vault from "@beacon/core/build/vault.js";

const { prisma, queueScans, scanPlanSelect } = db;
const { scopes, seal, signPayload } = vault;
const database = new URL(process.env.DATABASE_URL);
assert.equal(
  database.host,
  "127.0.0.1:55432",
  "only runs against the local database",
);

const site = {
  broken: true,
  previewBroken: false,
  hooks: [],
  tracker: [],
  logins: 0,
  seenHeaders: new Set(),
};
const html = (body) =>
  `<!doctype html><html lang="en"><title>Fixture</title><main><h1>Fixture</h1>${body}</main></html>`;
const signingSecret = randomUUID();
const fixture = createServer(async (request, response) => {
  const url = new URL(request.url, "http://fixture");
  let body = "";
  for await (const part of request) body += part;
  if (request.headers["x-staging"])
    site.seenHeaders.add(request.headers["x-staging"]);
  if (url.pathname === "/hook") {
    site.hooks.push({ headers: request.headers, body });
    return response.end("ok");
  }
  if (url.pathname.startsWith("/repos/")) {
    site.tracker.push({
      method: request.method,
      path: url.pathname,
      data: body && JSON.parse(body),
      auth: request.headers.authorization,
    });
    response.setHeader("content-type", "application/json");
    return response.end(
      JSON.stringify({ number: 7, html_url: "http://tracker.test/7" }),
    );
  }
  const signedIn = request.headers.cookie?.includes("session=good");
  if (url.pathname === "/login" && request.method === "POST") {
    site.logins++;
    const good = new URLSearchParams(body).get("password") === "correct horse";
    if (good)
      response.setHeader("set-cookie", "session=good; Path=/; HttpOnly");
    response.writeHead(303, { location: good ? "/account" : "/login" });
    return response.end();
  }
  if (url.pathname.startsWith("/account") && !signedIn) {
    response.writeHead(302, { location: "/login" });
    return response.end();
  }
  const pages = {
    "/login":
      '<form method="post"><label>Email <input type="email" name="email"></label><label>Password <input type="password" name="password"></label><button>Sign in</button></form>',
    "/account":
      '<p data-testid="hello">Hello</p><div data-beacon-mask><img src="/x.png" id="private-photo"></div><input name="card" value="4242 4242 4242 4242">',
    "/shop": `${site.broken ? '<button id="cart"></button>' : ""}<button aria-expanded="false" onclick="this.setAttribute('aria-expanded','true');document.getElementById('menu').hidden=false">Menu</button><div id="menu" hidden><input name="in-menu"></div>`,
    "/checkout":
      '<form action="/done"><label>Name <input name="name"></label><button>Continue</button></form>',
    "/done":
      '<h2>Review</h2><select name="size"><option>S</option></select><button>Place order</button>',
  };
  response.setHeader("content-type", "text/html");
  if (!pages[url.pathname]) response.statusCode = 404;
  response.end(html(pages[url.pathname] ?? "Not here"));
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");
const origin = `http://127.0.0.1:${fixture.address().port}`;
const host = new URL(origin).host;

async function until(read, ready, what, ms = 45_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (ready(value)) return value;
    assert(
      Date.now() < end,
      `${what} took too long: ${JSON.stringify(value)?.slice(0, 400)}`,
    );
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

const userId = randomUUID();
const organizationId = randomUUID();
await prisma.user.create({
  data: {
    id: userId,
    name: "Platform Test",
    email: `platform-${userId}@example.test`,
  },
});
await prisma.organization.create({
  data: {
    id: organizationId,
    name: "Platform Test",
    members: { create: { userId, role: "OWNER" } },
  },
});
try {
  const project = await prisma.project.create({
    data: {
      userId,
      organizationId,
      host,
      scanStates: true,
      alerts: { create: {} },
    },
  });
  const environmentId = randomUUID();
  await prisma.environment.create({
    data: {
      id: environmentId,
      projectId: project.id,
      name: "Staging",
      kind: "STAGING",
      baseUrl: origin,
      headers: seal(
        JSON.stringify({ "x-staging": "yes" }),
        scopes.headers(environmentId),
      ),
      variables: seal(
        JSON.stringify({ NAME: "Ada" }),
        scopes.variables(environmentId),
      ),
    },
  });
  const profileId = randomUUID();
  const credentials = (password) =>
    seal(
      JSON.stringify({ username: "a@example.test", password }),
      scopes.credentials(profileId),
    );
  await prisma.authProfile.create({
    data: {
      id: profileId,
      environmentId,
      name: "Customer",
      method: "FORM",
      loginPath: "/login",
      successPath: "/account",
      successSelector: "testid=hello",
      secret: credentials("wrong"),
      checkPending: true,
    },
  });
  const profile = () =>
    prisma.authProfile.findUniqueOrThrow({ where: { id: profileId } });
  const hookId = randomUUID();
  const trackerId = randomUUID();
  await prisma.integration.createMany({
    data: [
      {
        id: hookId,
        organizationId,
        kind: "WEBHOOK",
        name: "Hook",
        config: { url: `${origin}/hook` },
        secret: seal(signingSecret, scopes.integration(hookId)),
        events: [
          "scan.completed",
          "scan.failed",
          "issue.created",
          "issue.reopened",
          "issue.resolved",
          "run.finished",
        ],
      },
      {
        id: trackerId,
        organizationId,
        kind: "GITHUB",
        name: "GitHub",
        config: { project: "acme/shop", url: origin },
        secret: seal("gh-token", scopes.integration(trackerId)),
      },
    ],
  });
  const addPage = (path, data = {}) =>
    prisma.route.create({
      data: { userId, projectId: project.id, url: origin + path, ...data },
    });
  const scan = async (ids, options = {}) => {
    const routes = await prisma.route.findMany({
      where: { id: { in: ids } },
      select: scanPlanSelect,
    });
    const queued = await prisma.$transaction((tx) =>
      queueScans(tx, routes, { userId, trigger: "MANUAL", ...options }),
    );
    const done = await until(
      () =>
        prisma.scanJob.findMany({
          where: { id: { in: queued.map(({ id }) => id) } },
          include: { violations: true },
        }),
      (scans) => scans.every((item) => item.settled),
      "scan",
    );
    return ids.flatMap((id) => done.filter((item) => item.routeId === id));
  };

  const [shop, missing, locked] = await Promise.all([
    addPage("/shop", { viewports: ["desktop", "mobile"] }),
    addPage("/missing"),
    addPage("/account"),
  ]);
  const [first, [notFound], [walled], failedProfile] = await Promise.all([
    scan([shop.id]),
    scan([missing.id]),
    scan([locked.id]),
    until(profile, (row) => row.status === "FAILED", "failed sign-in"),
  ]);
  assert.match(failedProfile.error, /ended up on \/login/);
  assert(!failedProfile.error.includes("wrong"));
  assert.equal(notFound.status, "FAILED");
  assert.match(notFound.error, /404/);
  assert.equal(walled.status, "BLOCKED");
  assert.equal(walled.violations.length, 0);
  assert.equal(first.length, 2);
  for (const item of first) {
    assert.equal(item.status, "COMPLETED");
    assert(item.engineVersion && item.score < 100);
    assert(
      item.violations.some(
        (v) =>
          v.ruleId === "button-name" && v.tags.includes("wcag412") && v.issueId,
      ),
    );
    assert(
      item.violations.some((v) =>
        JSON.stringify(v.nodes).includes("After opening “Menu”"),
      ),
      "the opened menu is checked",
    );
    assert.deepEqual(item.result.statesTested, ["Menu"]);
  }
  const mobile = first.find((item) => item.viewport === "mobile");
  assert.equal(mobile.result.testEnvironment.viewport.width, 390);
  console.log("Screen sizes, opened menus, 404s and sign-in walls passed");

  const signIn = async () => {
    await prisma.authProfile.update({
      where: { id: profileId },
      data: {
        secret: credentials("correct horse"),
        revision: 1,
        checkPending: true,
        status: "UNVERIFIED",
      },
    });
    await until(profile, (row) => row.status === "VERIFIED", "sign-in check");
    const before = site.logins;
    const [signedIn] = await Promise.all([
      addPage("/account?tab=1", { profileId }),
      addPage("/account?tab=2", { profileId }),
    ]).then((pages) => scan(pages.map(({ id }) => id)));
    assert.equal(signedIn.status, "COMPLETED", signedIn.error);
    assert.equal(site.logins, before, "a saved session is reused");
    assert(site.seenHeaders.has("yes"), "environment headers are sent");
    const evidence = signedIn.violations
      .flatMap((v) => v.nodes.map((node) => node.html))
      .join("\n");
    assert(
      evidence.includes("(hidden)") &&
        !evidence.includes("private-photo") &&
        !evidence.includes("4242"),
      "masked content stays private",
    );
    const stored = await profile();
    assert(
      stored.session.startsWith("v1.") && !stored.session.includes("good"),
    );
    await prisma.authProfile.update({
      where: { id: profileId },
      data: {
        session: seal(
          JSON.stringify({ cookies: [], origins: [] }),
          scopes.session(profileId),
        ),
      },
    });
    const [renewed] = await scan([signedIn.routeId]);
    assert.equal(renewed.status, "COMPLETED", renewed.error);
    assert.equal(
      site.logins,
      before + 1,
      "an ended session signs in again once",
    );
    console.log("Sign-in, session reuse, renewal and masking passed");
  };

  const lifecycle = async () => {
    const issue = () =>
      prisma.issue.findFirstOrThrow({
        where: {
          projectId: project.id,
          routeId: shop.id,
          ruleId: "button-name",
          variant: { startsWith: "desktop" },
        },
        include: { events: { orderBy: { createdAt: "asc" } }, tickets: true },
      });
    const ticket = await prisma.issueTicket.create({
      data: { issueId: (await issue()).id, integrationId: trackerId },
    });
    await prisma.delivery.create({
      data: { organizationId, kind: "ticket", target: ticket.id, payload: {} },
    });
    await until(issue, (row) => row.tickets[0]?.key === "#7", "ticket");
    site.broken = false;
    const fixed = await scan([shop.id]);
    assert.equal((await issue()).status, "RESOLVED");
    assert(
      fixed[0].comparison.resolved >= 1 && fixed[0].comparison.added === 0,
    );
    await until(issue, (row) => row.tickets[0].closed, "ticket close");
    site.broken = true;
    const preview = await prisma.scanRun.create({
      data: { projectId: project.id, trigger: "API", baseUrl: origin },
    });
    const [previewed] = await scan([shop.id], {
      runId: preview.id,
      trigger: "API",
      preview: true,
    });
    const blocked = await until(
      () => prisma.scanRun.findUniqueOrThrow({ where: { id: preview.id } }),
      (row) => row.finishedAt,
      "preview result",
    );
    assert.equal(blocked.passed, false);
    assert(previewed.comparison.added >= 1);
    assert.equal(
      (await issue()).status,
      "RESOLVED",
      "a preview doesn't reopen the live site's issues",
    );
    const run = await prisma.scanRun.create({
      data: { projectId: project.id, trigger: "API", commit: "abc123" },
    });
    await scan([shop.id], { runId: run.id, trigger: "API" });
    const reopened = await issue();
    assert.equal(reopened.status, "REOPENED");
    assert.equal(reopened.reopenCount, 1);
    const finished = await until(
      () => prisma.scanRun.findUniqueOrThrow({ where: { id: run.id } }),
      (row) => row.finishedAt,
      "run result",
    );
    assert.equal(finished.passed, false);
    assert.match(finished.result.reasons[0], /new critical/);
    const again = await prisma.scanRun.create({
      data: { projectId: project.id, trigger: "API" },
    });
    await scan([shop.id], { runId: again.id, trigger: "API" });
    const second = await until(
      () => prisma.scanRun.findUniqueOrThrow({ where: { id: again.id } }),
      (row) => row.finishedAt,
      "second run",
    );
    assert.equal(
      second.passed,
      false,
      "running again doesn't accept the regression",
    );
    await until(
      () => site.tracker,
      (calls) =>
        calls.some(
          (c) =>
            c.path.endsWith("/statuses/abc123") && c.data.state === "failure",
        ),
      "commit status",
    );
    assert(site.tracker.every((call) => call.auth === "Bearer gh-token"));
    const alerts = await prisma.alertRule.findUniqueOrThrow({
      where: { projectId: project.id },
    });
    assert(
      alerts.pending.some((item) => item.text.startsWith("Came back:")) &&
        alerts.nextDigestAt,
    );
    console.log("Issue lifecycle, tickets, CI result and alerts passed");
  };

  const journeys = async () => {
    const steps = [
      {
        id: "s1",
        label: "",
        action: "fill",
        target: "label=Name",
        value: "{{NAME}}",
      },
      {
        id: "s2",
        label: "",
        action: "click",
        target: 'role=button[name="Continue"]',
      },
      { id: "s3", label: "Review order", action: "scan" },
      { id: "s4", label: "", action: "click", target: "text=Place order" },
    ];
    const journey = await prisma.journey.create({
      data: {
        projectId: project.id,
        environmentId,
        name: "Checkout",
        startUrl: `${origin}/checkout`,
        steps,
      },
    });
    const play = async (list) => {
      const { id } = await prisma.journeyRun.create({
        data: { journeyId: journey.id, version: 1, steps: list },
      });
      return until(
        () =>
          prisma.journeyRun.findUniqueOrThrow({
            where: { id },
            include: { checkpoints: true },
          }),
        (row) => row.settled,
        "journey",
      );
    };
    const [stopped, played, worded, missing] = await Promise.all([
      play(steps),
      play(steps.slice(0, 3)),
      play([
        { ...steps[0], target: "name" },
        { ...steps[1], target: "continue" },
        steps[2],
      ]),
      play([{ ...steps[1], target: "#not-here" }, steps[2]]),
    ]);
    assert.equal(worded.status, "COMPLETED", worded.error);
    assert.equal(missing.status, "FAILED");
    assert.match(missing.error, /use text=, like text=Add to cart/);
    // Typing and scanning take one picture, a click one before and one after.
    const frames = await prisma.journeyFrame.findMany({
      where: { runId: played.id },
      orderBy: [{ position: "asc" }, { before: "desc" }],
    });
    assert.deepEqual(
      frames.map((frame) => [frame.position, frame.before, !!frame.box]),
      [[0, false, true], [1, true, true], [1, false, false], [2, false, false]],
    );
    // The typed name's field is one flat colour.
    const { x, y, w, h } = frames[0].box;
    const picture = sharp(Buffer.from(frames[0].image));
    const scale = (await picture.metadata()).width / frames[0].width;
    // Stats read the source image, so the crop has to be one.
    const field = await picture
      .extract({
        left: Math.ceil((x + 5) * scale),
        top: Math.ceil((y + 5) * scale),
        width: Math.floor((w - 10) * scale),
        height: Math.floor((h - 10) * scale),
      })
      .toBuffer();
    const { channels } = await sharp(field).stats();
    assert(channels.every((channel) => channel.stdev < 3), "typed text is covered");
    assert.equal(await prisma.journeyFrame.count({ where: { runId: missing.id } }), 1);
    assert.equal(stopped.status, "FAILED");
    assert.match(stopped.error, /could change real data/);
    assert.equal(played.status, "COMPLETED", played.error);
    assert.equal(played.checkpoints.length, 1);
    assert(
      played.checkpoints[0].findings.some(
        (finding) => finding.ruleId === "select-name",
      ),
    );
    assert(!JSON.stringify([played.log, played.error]).includes("Ada"));
    const found = await prisma.issue.findFirstOrThrow({
      where: { journeyId: journey.id, ruleId: "select-name" },
    });
    assert.equal(found.place, "Checkout: Review order");
    console.log("Journeys passed");
  };

  // Separate pages, so they can share the workers.
  await Promise.all([signIn(), lifecycle(), journeys()]);

  await until(
    () => site.hooks.length,
    (count) => count >= 8,
    "webhooks",
  );
  for (const { headers, body } of site.hooks)
    assert.equal(
      headers["beacon-signature"],
      `v1=${signPayload(signingSecret, headers["beacon-timestamp"], body)}`,
    );
  const events = new Set(site.hooks.map(({ body }) => JSON.parse(body).event));
  for (const event of [
    "scan.completed",
    "issue.created",
    "issue.resolved",
    "issue.reopened",
  ])
    assert(events.has(event), event);
  console.log("Signed webhooks passed");

  const report = await db.buildReport({
    organizationId,
    kind: "technical",
    from: new Date(Date.now() - 86_400_000),
    to: new Date(),
  });
  assert(report.score > 0 && report.issues.length && report.reopened >= 1);
  console.log("Report data passed");
} finally {
  const captures = await prisma.$queryRaw`
    SELECT unnest(ARRAY["screenshotUrl", "thumbnailUrl", "violationsScreenshotUrl"]) AS url FROM scan_job WHERE "userId" = ${userId}
    UNION SELECT unnest(ARRAY[c."screenshotUrl", c."thumbnailUrl"]) FROM journey_checkpoint c JOIN journey_run r ON r.id = c."runId"
      JOIN journey j ON j.id = r."journeyId" JOIN project p ON p.id = j."projectId" WHERE p."userId" = ${userId}`;
  // The scanner removes the files.
  await prisma.pendingCaptureDeletion.createMany({
    data: captures.filter(({ url }) => url),
    skipDuplicates: true,
  });
  await prisma.scanJob.deleteMany({ where: { userId } });
  await prisma.route.deleteMany({ where: { userId } });
  await prisma.organization.deleteMany({ where: { id: organizationId } });
  await prisma.user.deleteMany({ where: { id: userId } });
  await prisma.$disconnect();
  fixture.close();
}
