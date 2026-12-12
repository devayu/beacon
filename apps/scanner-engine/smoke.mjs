// Run against the local dev stack with "hush run -- pnpm smoke".
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { once } from "node:events";
import { chromium } from "playwright";
import db from "@beacon/db";

const origin = "http://localhost:3001";
const url = new URL(process.env.DATABASE_URL);
assert.equal(url.host, "127.0.0.1:55432");
assert.equal(url.pathname, "/beacon");
assert.equal(process.env.BETTER_AUTH_URL, origin);
assert(
  !process.env.UPLOADTHING_TOKEN &&
    !process.env.GEMINI_API_KEY &&
    !process.env.OPENAI_API_KEY,
  "Smoke test requires local scoring and screenshot storage"
);

const email = `smoke-${randomUUID()}@example.test`;
const password = randomUUID();
const browser = await chromium.launch();
const fixture = createServer((request, response) => {
  response.setHeader("Content-Type", "text/html");
  response.end(
    `<!doctype html><html lang="en"><title>Beacon test</title><main><h1>Test page</h1>${request.url === "/issues" ? "<button></button><input>" : ""}</main></html>`
  );
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");
const page = await browser.newPage({ baseURL: origin });
page.setDefaultTimeout(20000);
page.on("pageerror", (error) => console.error(error.message.slice(0, 160)));
page.on("response", (response) => {
  if (response.status() >= 400)
    console.error(new URL(response.url()).pathname, response.status());
});

const shots = process.env.SMOKE_SHOTS;
async function shot(name) {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png`, fullPage: false });
}

try {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const pin = page.getByRole("button", { name: /Email field has no label/ });
  await pin.click({ timeout: 15000 });
  await page.getByText('<label for="email">Work email</label>').waitFor();
  await shot("landing");
  console.log("Landing demo passed");

  await page.goto("/sign-up");
  await shot("sign-up");
  await page.locator('[name="name"]').fill("Beacon Test");
  await page.locator('[name="email"]').fill(email);
  await page.locator('[name="password"]').fill(password);
  await page.locator('[name="confirmPassword"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/routes");
  await shot("pages-empty");
  console.log("Sign-up passed");

  await page.getByRole("button", { name: /Beacon Test/ }).click();
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await page.waitForURL("**/sign-in");
  await page.locator('[name="email"]').fill(email);
  await page.locator('[name="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL("**/routes");
  console.log("Sign-out and sign-in passed");

  const port = fixture.address().port;
  const targets = [`http://127.0.0.1:${port}/issues`, `http://127.0.0.1:${port}/clean`];
  if (shots) targets.push(`${origin}/demo`);
  await page.waitForLoadState("networkidle");
  for (const target of targets) {
    if (new URL(page.url()).pathname !== "/routes") await page.goto("/routes");
    await page.getByRole("button", { name: "Add page", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("URL").fill(target);
    await dialog.locator('button[type="submit"]').click();
    await dialog.waitFor({ state: "hidden" });
    await page.locator(".page-card", { hasText: target }).getByRole("link").click();
    await page.getByRole("heading", { name: "Scan this page" }).waitFor();
    await page.getByRole("button", { name: "Scan page" }).first().click();
    const done = page.locator(".ld-row, .ld-clean h3");
    await done.first().waitFor({ timeout: 60000 }).catch(async (error) => {
      console.error(await page.locator("main").innerText());
      throw error;
    });
    if (target.endsWith("/issues")) {
      const detail = page.locator(".ld-detail");
      await page.locator(".ld-list").getByRole("button", { name: /Form elements must have labels/i }).click();
      await detail.locator("pre").filter({ hasText: "<input" }).first().waitFor();
      assert((await page.locator(".lens-pin").count()) >= 2, "findings are pinned");
      const finding = page.locator(".ld-list").getByRole("button", { name: /button-name/ });
      await finding.click();
      await detail.locator("pre").filter({ hasText: "<button" }).first().waitFor();
      await page.reload();
      await detail.locator("pre").filter({ hasText: "<button" }).first().waitFor();
      assert.equal(await finding.getAttribute("aria-current"), "true");
      await page.keyboard.press("j");
      await detail.locator("pre").filter({ hasText: "<input" }).first().waitFor();
      for (const view of ["Pins", "Highlighted"]) {
        await page.getByRole("button", { name: view, exact: true }).click();
        const src = await page.locator(".lc-shot img").getAttribute("src");
        assert.match(src, /^\/api\/screenshots\//);
        const image = await page.request.get(src);
        assert.equal(image.status(), 200);
        assert.equal(image.headers()["content-type"], "image/png");
        assert.equal((await fetch(origin + src)).status, 401);
      }
      await page.getByRole("button", { name: "Pins", exact: true }).click();
    } else if (target.endsWith("/clean")) {
      await page.getByText("No automated issues found", { exact: true }).waitFor();
    } else {
      await page.locator(".lens-pin").first().waitFor();
      await page.waitForTimeout(900);
      await shot("route-lens");
      await page.locator(".lens-pin").nth(3).click();
      await page.waitForTimeout(900);
      await shot("route-lens-pin");
    }
    console.log(`Scan passed for ${new URL(target).pathname}`);
  }
  if (shots) {
    await page.goto("/routes");
    await page.waitForTimeout(800);
    await shot("pages");
    await page.goto("/issues");
    await shot("issues");
    await page.goto("/history");
    await shot("history");
    await page.goto("/routes");
    await page.locator(".page-card", { hasText: "/demo" }).getByRole("link").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(800);
    await shot("route-mobile");
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page.waitForTimeout(500);
    await shot("nav-mobile");
  }
} finally {
  await browser.close();
  fixture.close();
  const user = await db.prisma.user.findUnique({ where: { email } });
  if (user) {
    const where = { userId: user.id };
    const jobs = await db.prisma.scanJob.findMany({ where });
    for (const job of jobs) {
      for (const src of [job.screenshotUrl, job.violationsScreenshotUrl]) {
        if (src && /^\/api\/screenshots\/[a-f0-9_-]+\.png$/.test(src)) {
          await unlink(
            "accessibility-reports/screenshots/" + src.split("/").pop()
          );
        }
      }
    }
    await db.prisma.$transaction([
      db.prisma.scanJob.deleteMany({ where }),
      db.prisma.route.deleteMany({ where }),
      db.prisma.user.delete({ where: { id: user.id } }),
    ]);
  }
  await db.prisma.$disconnect();
}
