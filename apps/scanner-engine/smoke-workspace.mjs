// The team side of Beacon in a real browser. Run with "hush run -- pnpm smoke".
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { chromium } from "playwright";
import core from "@beacon/core";
import db from "@beacon/db";

const { prisma, queueScans, scanPlanSelect } = db;
const origin = "http://localhost:3001";
assert.equal(new URL(process.env.DATABASE_URL).host, "127.0.0.1:55432");
assert.equal(process.env.BETTER_AUTH_URL, origin);

const fixture = createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://site");
  const body = {
    "/": '<a href="/cart">Cart</a><button></button>',
    "/cart": '<form action="/done"><label>Name <input name="name"></label> <button>Continue</button></form>',
    "/done": '<p>Thanks</p><input name="code">',
  }[pathname];
  if (!body) response.statusCode = 404;
  response.setHeader("Content-Type", "text/html");
  response.end(
    `<!doctype html><html lang="en"><title>Shop</title><main><h1>Shop</h1>${body ?? "Missing"}</main></html>`,
  );
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");
const site = "http://127.0.0.1:" + fixture.address().port;

const password = randomUUID();
const email = `smoke-lead-${randomUUID()}@example.test`;
const mateEmail = `smoke-mate-${randomUUID()}@example.test`;
const browser = await chromium.launch();
const problems = [];
async function open() {
  const context = await browser.newContext({
    baseURL: origin,
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on("pageerror", (error) => problems.push(error.message.slice(0, 300)));
  return page;
}
async function signUp(page, name, address) {
  await page.locator('[name="name"]').fill(name);
  await page.locator('[name="email"]').fill(address);
  await page.locator('[name="password"]').fill(password);
  await page.locator('[name="confirmPassword"]').fill(password);
  await page.locator('button[type="submit"]').click();
}
async function choose(scope, label, option) {
  await scope.getByRole("combobox", { name: label, exact: true }).click();
  await scope
    .page()
    .getByRole("option", { name: option, exact: true })
    .click();
}
async function until(read, done, what) {
  const deadline = Date.now() + 45000;
  for (;;) {
    const value = await read();
    if (done(value)) return value;
    assert(Date.now() < deadline, "timed out waiting for " + what);
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

let organizationId;
try {
  const page = await open();
  const dialog = page.getByRole("dialog");
  const main = page.locator("main");
  await page.goto("/issues");
  await page.waitForURL("**/sign-in?next=%2Fissues");
  await page.goto("/sign-up");
  await signUp(page, "Smoke Lead", email);
  await page.waitForURL("**/overview");
  await page.getByRole("heading", { name: "Add your first website" }).waitFor();
  const lead = await prisma.user.findUniqueOrThrow({ where: { email } });
  ({ organizationId } = await prisma.member.findFirstOrThrow({ where: { userId: lead.id } }));
  const project = await prisma.project.create({
    data: {
      userId: lead.id,
      organizationId,
      name: "Smoke Shop",
      host: new URL(site).host,
      alerts: { create: {} },
      routes: { create: { userId: lead.id, url: site + "/" } },
    },
    include: { routes: { select: scanPlanSelect } },
  });
  const [scan] = await prisma.$transaction((tx) =>
    queueScans(tx, project.routes, { userId: lead.id, trigger: "MANUAL" }),
  );
  await until(
    () => prisma.scanJob.findUniqueOrThrow({ where: { id: scan.id } }),
    (row) => row.settled,
    "the first scan",
  );
  const base = "/websites/" + project.id;

  const labels = ["Overview", "Websites", "All issues", "Scan history", "Analytics", "Reports", "Integrations", "Team", "Billing", "Settings"];
  await page.goto("/overview");
  assert.deepEqual(
    await page.locator(".ws-nav-link").evaluateAll((links) => links.map((link) => link.getAttribute("aria-label"))),
    labels,
  );
  for (const label of labels) {
    await page.locator(".ws-nav").getByRole("link", { name: label, exact: true }).click();
    await page.locator(`.ws-nav-link[aria-label="${label}"][aria-current="page"]`).waitFor();
    await main.getByRole("heading", { level: 1 }).waitFor();
  }
  await page.goto(base);
  for (const section of ["Routes", "Environments", "Issues", "Scans", "Journeys", "Assessments", "Monitoring", "Settings", "Overview"]) {
    await main.getByRole("navigation").getByRole("link", { name: new RegExp("^" + section) }).click();
    await page.waitForURL("**" + base + (section === "Overview" ? "" : "/" + section.toLowerCase()));
  }
  console.log("Every navigation screen opened");

  await page.goto("/issues");
  await page.locator(".issue-row").getByRole("link", { name: /Buttons must have/ }).click();
  await page.waitForURL("**/issues/*");
  await choose(main, "Assignee", "Smoke Lead");
  const issue = () => prisma.issue.findFirstOrThrow({ where: { projectId: project.id, ruleId: "button-name" } });
  await until(issue, (row) => row.assigneeId === lead.id, "the assignee");
  await main.getByLabel("Comment", { exact: true }).fill("The icon needs a name.");
  await main.getByRole("button", { name: "Comment", exact: true }).click();
  await main.getByRole("listitem").filter({ hasText: "The icon needs a name." }).waitFor();
  await choose(main, "Status", "Accepted risk");
  await dialog.getByLabel("Reason").fill("Replaced next week");
  await dialog.getByRole("button", { name: "Accept risk" }).click();
  await dialog.waitFor({ state: "hidden" });
  assert.equal((await issue()).status, "ACCEPTED_RISK");
  console.log("Issue triage passed");

  await page.goto(base + "/journeys/new");
  await main.getByLabel("Name", { exact: true }).first().fill("Buy something");
  await main.getByLabel("Start address").fill(site + "/cart");
  await main.getByRole("button", { name: "Paste a recording" }).click();
  await dialog
    .getByLabel("Recording")
    .fill(
      "await page.getByLabel('Name').fill('Ada');\nawait page.getByRole('button', { name: 'Continue' }).click();",
    );
  await dialog.getByRole("button", { name: "Use these steps" }).click();
  await dialog.waitFor({ state: "hidden" });
  if (!(await main.locator('.step[data-scan="true"]').count()))
    await main.getByRole("button", { name: "Add scan" }).click();
  await main.locator('.step[data-scan="true"]').last().getByLabel("Name").fill("Thanks page");
  await main.getByRole("button", { name: "Create journey" }).click();
  await page.waitForURL(/\/journeys\/(?!new)[a-z0-9-]+$/);
  await main.getByRole("button", { name: "Run", exact: true }).click();
  // The run shows itself without a reload, glass first.
  await main.locator(".replay").waitFor();
  await main.locator(".replay-frame img").first().waitFor();
  await until(
    () => prisma.journeyRun.findFirst({ where: { journey: { projectId: project.id } } }),
    (run) => run?.settled,
    "the journey",
  );
  await main.getByRole("heading", { name: "Result" }).waitFor();
  await page.reload();
  await main.getByRole("heading", { name: "Result" }).waitFor();
  const steps = main.locator(".journey-steps > li");
  assert.equal(await steps.locator("button.journey-shot img").count(), await steps.count(), "every step has a picture");
  await steps.nth(1).getByRole("button", { name: "Show step 2 above" }).click();
  await main.locator('.replay-mark[data-click="true"]').waitFor();
  await main.getByAltText(/^Step 2, just before the click/).waitFor();
  const next = main.getByRole("button", { name: "Next picture" });
  while (await next.isEnabled()) await next.click();
  await main.getByRole("button", { name: "Replay", exact: true }).click();
  await main.getByRole("button", { name: "Pause", exact: true }).waitFor();
  await main.locator('.replay-frame .reeded[data-material="scan"][data-shown="true"]').waitFor({ state: "attached" });
  await main.getByRole("button", { name: "Replay", exact: true }).waitFor();
  const picture = await main.locator(".replay-frame img").first().getAttribute("src");
  assert.equal((await page.request.get(picture)).status(), 200);
  const stranger = await browser.newContext({ baseURL: origin });
  assert.equal((await stranger.request.get(picture)).status(), 404, "pictures need access to the journey");
  await stranger.close();
  await main.getByText("1 finding", { exact: true }).first().waitFor();
  console.log("Journey recording and run passed");

  await page.goto(base + "/assessments");
  await main.getByRole("button", { name: "New assessment" }).click();
  await dialog.getByLabel("Title").fill("Release check");
  await dialog.getByLabel("Scope").fill("Home and cart");
  await dialog.getByRole("button", { name: "Start assessment" }).click();
  await page.waitForURL("**/assessments/*");
  const result = main.getByRole("group", { name: /^Result for/ }).first();
  await result.getByRole("button", { name: "Pass" }).click();
  await until(
    () => prisma.assessmentResult.count({ where: { assessment: { projectId: project.id }, result: "PASS" } }),
    (count) => count === 1,
    "the check result",
  );
  await main.getByRole("button", { name: "Sign off" }).click();
  await page.getByText(/\d+ checks still need a result\./).first().waitFor();
  const assessment = await prisma.assessment.findFirstOrThrow({
    where: { projectId: project.id },
    include: { results: true },
  });
  await prisma.assessmentResult.createMany({
    data: core
      .manualChecks(assessment.standard)
      .filter((check) => check.key !== assessment.results[0].key)
      .map((check) => ({ assessmentId: assessment.id, key: check.key, result: "NOT_APPLICABLE", updatedBy: "Smoke Lead" })),
  });
  await main.getByRole("button", { name: "Sign off" }).click();
  await main.getByText(/^Signed off by Smoke Lead/).waitFor();
  assert(await result.getByRole("button", { name: "Fail" }).isDisabled());
  console.log("Assessment and sign-off passed");

  await page.goto("/reports");
  await main.getByRole("button", { name: "New report" }).click();
  await dialog.getByLabel("Title").fill("December health");
  await dialog.getByRole("button", { name: "Create report" }).click();
  await page.waitForURL("**/reports/*");
  await main.getByRole("heading", { name: "December health" }).waitFor();
  await main.getByRole("button", { name: "Share", exact: true }).click();
  await dialog.getByRole("button", { name: "Create link" }).click();
  await dialog.waitFor({ state: "hidden" });
  await main.getByRole("button", { name: "Shared", exact: true }).click();
  const link = await dialog.getByLabel("Report link", { exact: true }).inputValue();
  const visitor = await open();
  await visitor.goto(link);
  await visitor.getByRole("heading", { name: "December health" }).waitFor();
  assert.equal(await visitor.locator(".ws-nav").count(), 0);
  await dialog.getByRole("button", { name: "Turn the link off" }).click();
  await until(
    () => visitor.request.get(link),
    (answer) => answer.status() === 404,
    "the link to stop working",
  );
  await visitor.context().close();
  console.log("Report, shared link and its removal passed");

  await page.goto("/team");
  await main.getByRole("button", { name: "Invite" }).click();
  await dialog.getByLabel("Email").fill(mateEmail);
  await choose(dialog, "Role", "Viewer");
  await dialog.getByRole("button", { name: "Create invitation" }).click();
  const invitation = await dialog.getByLabel("Invitation link", { exact: true }).inputValue();
  await dialog.getByRole("button", { name: "Done" }).click();
  const mate = await open();
  await mate.goto(invitation);
  await mate.getByRole("link", { name: "Create an account" }).click();
  await mate.waitForURL("**/sign-up?next=*");
  await signUp(mate, "Smoke Mate", mateEmail);
  await mate.waitForURL("**/join/*");
  await mate.getByRole("button", { name: "Join workspace" }).click();
  await mate.waitForURL("**/overview");
  await mate.goto("/issues");
  await mate.locator(".issue-row").first().waitFor();
  assert.equal(await mate.locator(".issue-row").getByRole("checkbox").count(), 0, "a viewer can't triage");
  await mate.goto(base + "/routes");
  await mate.locator(".page-card").first().waitFor();
  assert.equal(await mate.locator("main").getByRole("button", { name: /Rescan|Scan page|Add pages/ }).count(), 0);
  await mate.goto("/integrations");
  assert.equal(await mate.locator("main").getByRole("button", { name: "New key" }).count(), 0);
  await mate.context().close();
  console.log("Invitation, joining and viewer limits passed");

  await page.goto("/integrations");
  await main.getByRole("button", { name: "New key" }).click();
  await dialog.getByLabel("Name").fill("Smoke script");
  await choose(dialog, "Can", "Read only");
  await dialog.getByRole("button", { name: "Create key" }).click();
  const key = await dialog.getByLabel("API key", { exact: true }).inputValue();
  await dialog.getByRole("button", { name: "Done" }).click();
  const headers = { authorization: "Bearer " + key };
  const listed = await fetch(origin + "/api/v1/websites", { headers });
  assert.equal(listed.status, 200);
  assert(JSON.stringify(await listed.json()).includes(project.id));
  assert.equal((await fetch(origin + "/api/v1/websites")).status, 401);
  console.log("API key passed");

  assert.deepEqual(problems, [], "no page threw an error");
} finally {
  await browser.close();
  fixture.close();
  const users = await prisma.user.findMany({
    where: { email: { in: [email, mateEmail] } },
    select: { id: true },
  });
  const ids = users.map(({ id }) => id);
  if (organizationId) {
    const captures = await prisma.$queryRaw`
      SELECT unnest(ARRAY[s."screenshotUrl", s."thumbnailUrl", s."violationsScreenshotUrl"]) AS url FROM scan_job s
        JOIN route r ON r.id = s."routeId" JOIN project p ON p.id = r."projectId" WHERE p."organizationId" = ${organizationId}
      UNION SELECT unnest(ARRAY[c."screenshotUrl", c."thumbnailUrl"]) FROM journey_checkpoint c JOIN journey_run r ON r.id = c."runId"
        JOIN journey j ON j.id = r."journeyId" JOIN project p ON p.id = j."projectId" WHERE p."organizationId" = ${organizationId}`;
    await prisma.pendingCaptureDeletion.createMany({
      data: captures.filter(({ url }) => url),
      skipDuplicates: true,
    });
  }
  await prisma.scanJob.deleteMany({ where: { route: { userId: { in: ids } } } });
  await prisma.route.deleteMany({ where: { userId: { in: ids } } });
  await prisma.organization.deleteMany({ where: { members: { some: { userId: { in: ids } } } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.$disconnect();
}
