// Run against the local dev stack with "hush run -- pnpm smoke".
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { access, unlink } from "node:fs/promises";
import { createServer } from "node:http";
import { gzipSync } from "node:zlib";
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
let publishSitemap = false;
let holdCapture;
const fixture = createServer(async (request, response) => {
  if (request.url === "/manual" && holdCapture) {
    holdCapture.started.resolve();
    await holdCapture.release.promise;
  }
  if (publishSitemap) {
    const site = "http://127.0.0.1:" + fixture.address().port;
    if (request.url === "/robots.txt") return response.end("Sitemap: " + site + "/directory.xml");
    if (request.url === "/directory.xml") return response.end(
      `<sitemapindex><sitemap><loc>${site}/pages.xml.gz</loc></sitemap><sitemap><loc>${site}/directory.xml</loc></sitemap></sitemapindex>`
    );
    if (request.url === "/pages.xml.gz") {
      const urls = ["/issues", "/clean", "/products/one", "/products/two", "/unselected", "/products/one#hash"].map(p => site+p);
      urls.push("https://example.org/external");
      return response.end(gzipSync(`<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.map(url => "<url><loc>"+url+"</loc></url>").join("")}</urlset>`));
    }
  }
  if (request.url === "/missing") response.statusCode = 404;
  response.setHeader("Content-Type", "text/html");
  response.end(
    `<!doctype html><html lang="en"><title>Beacon test</title><main><h1>Test page</h1>${request.url === "/issues" ? "<button></button>" + '<div style="margin:18px"><input></div>'.repeat(127) : ""}</main></html>`
  );
});
fixture.listen(0, "127.0.0.1");
await once(fixture, "listening");
const context = await browser.newContext({ baseURL: origin });
const page = await context.newPage();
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
  await page.waitForLoadState("networkidle");
  const theme = page.getByRole("button", { name: /Switch to .* mode/i });
  for (const next of ["light", "dark", "light", "dark"]) {
    await theme.click();
    await page.locator(`html.${next}`).waitFor({ state: "attached" });
    await page.waitForFunction(() => document.querySelector(".theme-fade").getAnimations().length === 0);
  }
  assert.equal(await page.evaluate(() => document.getAnimations().filter(
    a => a.effect?.pseudoElement?.startsWith("::view-transition")
  ).length), 0, "theme changes must release their animations");
  for (const next of ["light", "dark"]) {
    await theme.click();
    await page.reload();
    await page.locator(`html.${next}`).waitFor({ state: "attached" });
    await page.waitForLoadState("networkidle");
  }
  console.log("Sign-in theme switching and reload passed");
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
    if (target.endsWith("/issues")) {
      await page.waitForTimeout(300);
      await shot("add-page");
      await dialog.getByLabel("URL").fill(`127.0.0.1:${port}/missing`);
      await dialog.locator('button[type="submit"]').click();
      await dialog.getByText(/Page not found/).waitFor();
      assert.equal(await page.locator(".page-card").count(), 0);
      await shot("missing-page");
    }
    await dialog.getByLabel("URL").fill(target.replace("http://", ""));
    await dialog.locator('button[type="submit"]').click();
    await dialog.getByRole("button", {name:"Add only"}).click();
    await dialog.waitFor({ state: "hidden" });
    const card = page.locator(".page-card", { hasText: target });
    const pageName = await card.locator(".page-card-body b").innerText();
    await page.evaluate(() => {
      window.reportMotion = [];
      document.addEventListener("animationstart", (event) => {
        if (event.pseudoElement.startsWith("::view-transition-group("))
          window.reportMotion.push(event.pseudoElement);
      });
    });
    await card.getByRole("link").click();
    await page.getByRole("heading", { name: "Scan this page" }).waitFor();
    assert.equal(await page.locator(".lc-crumbs h1").innerText(), pageName);
    // A loading boundary here would consume the transition before the report arrives.
    await page.waitForFunction(() =>
      window.reportMotion.some((name) => name.startsWith("::view-transition-group(page-"))
    );
    assert(await page.locator(".ws-panel").isHidden());
    await page.getByRole("button", { name: "Show project pages" }).click();
    await page.locator(".ws-panel").waitFor();
    assert.equal(await page.locator(".ws-panel .ws-group").count(), 1);
    assert.equal(await page.locator(".ws-group-head bdi").innerText(), new URL(target).host);
    await page.getByRole("button", { name: "Hide project pages" }).click();
    if (target.endsWith("/clean")) {
      await page.getByRole("button", {name:"Switch page"}).click();
      const switcher = page.getByRole("dialog", {name:"Switch project page"});
      await switcher.locator(".project-paths a[aria-current]").waitFor();
      assert.equal(await switcher.locator(".project-paths a").count(), 2);
      assert.equal(await switcher.locator(".ws-group-head bdi").innerText(), new URL(target).host);
      await page.keyboard.press("Escape");
      await switcher.waitFor({state:"hidden"});
    }
    await page.getByRole("button", { name: "Scan page" }).first().click();
    const done = page.locator(".ld-row, .ld-clean h3");
    await done.first().waitFor({ timeout: 60000 }).catch(async (error) => {
      console.error(await page.locator("main").innerText());
      throw error;
    });
    if (target.endsWith("/issues")) {
      const detail = page.locator(".ld-detail");
      const captureZoom = () => page.locator(".lc-zoom").evaluate(el => parseInt(el.innerText));
      const overviewZoom = await captureZoom();
      await page.locator(".ld-list").getByRole("button", { name: /Form elements must have labels/i }).click();
      await detail.locator("pre").filter({ hasText: "<input" }).first().waitFor();
      await page.waitForFunction(() => {
        const spot = document.querySelector(".lens-spot")?.getBoundingClientRect();
        const viewport = document.querySelector(".lc-view").getBoundingClientRect();
        return spot && spot.left >= viewport.left && spot.right <= viewport.right &&
          spot.top >= viewport.top && spot.bottom <= viewport.bottom &&
          parseInt(document.querySelector(".lc-zoom").innerText) > 100;
      });
      assert(await captureZoom() > overviewZoom, "finding details zoom the capture");
      const breakdown = detail.locator(".ld-analysis");
      const disclosure = breakdown.locator("summary");
      assert.match(await disclosure.innerText(), /Local estimate/);
      assert.equal(await breakdown.locator("dt").count(), 6);
      await breakdown.getByText(/127 affected element/).waitFor();
      await disclosure.press("Enter");
      assert(await breakdown.locator("dl").isHidden());
      await disclosure.press("Space");
      assert(await breakdown.locator("dl").isVisible());
      assert((await page.locator(".lens-pin").count()) >= 2, "findings are pinned");
      const picker = page.getByRole("button", {name: /^Affected element,/});
      const elementDialog = page.getByRole("dialog", {name:"Choose affected element"});
      const elementSearch = elementDialog.getByRole("combobox");
      await picker.click();
      await elementSearch.waitFor();
      assert.equal(await elementDialog.getByRole("option").count(), 127);
      assert(await elementDialog.evaluate(el => el.offsetHeight <= 336 && el.querySelector("ul").scrollHeight > el.offsetHeight));
      await page.waitForTimeout(300);
      await shot("affected-elements");
      await elementSearch.fill("not-a-match");
      await elementDialog.getByText("No matching elements").waitFor();
      await elementSearch.fill("input");
      await elementSearch.press("ArrowDown");
      await elementSearch.press("Enter");
      await elementDialog.waitFor({state:"hidden"});
      assert.equal(await picker.innerText(), "2 of 127");
      await picker.click();
      await elementSearch.fill("127");
      await elementDialog.getByRole("option").click();
      await elementDialog.waitFor({state:"hidden"});
      assert.equal(await picker.innerText(), "127 of 127");
      await page.waitForFunction(() => {
        const view = document.querySelector(".lc-view");
        return view.scrollTop > 0 && view.scrollHeight - view.scrollTop === view.clientHeight;
      });
      const scrollY = () => page.locator(".lc-view").evaluate((el) => el.scrollTop);
      const position = await scrollY();
      await page.getByRole("button", { name: "Highlighted", exact: true }).click();
      assert.equal(await page.locator(".lens-outline").count(), 127);
      assert.equal(await scrollY(), position);
      await page.getByRole("button", { name: "Pins", exact: true }).click();
      assert.equal(await scrollY(), position);
      assert.equal(await page.locator(".lens-pin").count(), await page.locator(".ld-row").count());
      await page.getByRole("button", { name: "All findings" }).click();
      assert.equal(await captureZoom(), overviewZoom, "returning to the list restores the overview zoom");
      const finding = page.locator(".ld-list").getByRole("button", { name: /button-name/ });
      await finding.click();
      await detail.locator("pre").filter({ hasText: "<button" }).first().waitFor();
      await page.reload();
      await detail.locator("pre").filter({ hasText: "<button" }).first().waitFor();
      assert.equal(await page.locator(".ld-row[aria-current=true]").count(), 1);
      const captureWidth = () =>
        page.locator(".lc-shot:visible").evaluate((node) => node.clientWidth);
      await page.getByRole("button", { name: "Fit to width" }).click();
      const initialWidth = await captureWidth();
      await page.getByRole("button", { name: "Hide findings" }).click();
      await page.locator(".lens-drawer").waitFor({ state: "hidden" });
      // The DOM hides immediately, but the outgoing snapshot can still flash.
      const fade = await page.locator(".lens-drawer").evaluate(async (drawer) => {
        const root = document.documentElement;
        const opacity = [];
        while (root.matches(":active-view-transition")) {
          const name = drawer.style.viewTransitionName;
          if (name) {
            const old = getComputedStyle(root, `::view-transition-old(${name})`);
            opacity.push(Number(old.opacity));
          }
          await new Promise(requestAnimationFrame);
        }
        return opacity;
      });
      assert(fade.length > 0, "the findings exit was observed");
      assert(fade.every((value, i) => !i || value <= fade[i - 1]),
        "the findings panel must not reappear as the transition ends");
      await page.getByRole("button", { name: "Fit to width" }).click();
      const fullWidth = await captureWidth();
      assert(fullWidth > initialWidth, "the capture expands into the drawer space");
      await page.getByRole("button", { name: "Zoom in" }).click();
      assert((await captureWidth()) > fullWidth);
      await page.getByRole("button", { name: "Zoom out" }).click();
      assert.equal(await captureWidth(), fullWidth);
      await page.getByRole("button", { name: "Show findings" }).click();
      await page.locator(".lens-drawer").waitFor();
      assert.equal(await page.locator(".ld-row[aria-current=true]").count(), 1);
      await page.keyboard.press("j");
      await detail.locator("pre").filter({ hasText: "<input" }).first().waitFor();
      await page.getByRole("button", {name:"Hide findings"}).click();
      await page.locator(".lc-selection .ld-position").click();
      await elementSearch.waitFor();
      await page.waitForTimeout(350);
      await shot("affected-elements-toolbar");
      await elementSearch.press("Escape");
      await elementDialog.waitFor({state:"hidden"});
      await page.getByRole("button", {name:"Show findings"}).click();
      await detail.waitFor();
      const original = await page.locator(".lc-shot img").getAttribute("src");
      for (const view of ["Pins", "Highlighted"]) {
        await page.getByRole("button", { name: view, exact: true }).click();
        const src = await page.locator(".lc-shot img").getAttribute("src");
        assert.equal(src, original, "both overlays use the same capture");
        if (view === "Highlighted") await page.locator(".lens-outline").first().waitFor();
        assert.match(src, /^\/api\/screenshots\//);
        const image = await page.request.get(src);
        assert.equal(image.status(), 200);
        assert.match(src, /\.(?:png|webp)$/);
        assert.equal(image.headers()["content-type"], src.endsWith(".webp") ? "image/webp" : "image/png");
        assert.match(image.headers()["cache-control"], /private/);
        assert.match(image.headers().vary, /cookie/i);
        assert.equal((await fetch(origin + src)).status, 401);
      }
      await page.getByRole("button", { name: "Pins", exact: true }).click();
      const reportUrl = page.url();
      await page.getByRole("button", { name: "Page settings" }).click();
      await dialog.getByLabel("Page name").fill("Discard me");
      await dialog.getByRole("button", { name: "Cancel" }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(page.url(), reportUrl);
      assert.equal(await page.locator(".lc-crumbs h1").innerText(), pageName);
      assert(await detail.isVisible());
      await page.getByRole("button", { name: "Highlighted", exact: true }).click();
      await page.getByRole("button", { name: "Page settings" }).click();
      assert.equal(await dialog.getByLabel("Page name").inputValue(), "");
      await dialog.getByRole("button", { name: "Daily" }).click();
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(page.url(), reportUrl);
      assert(await detail.isVisible());
      assert.equal(await page.getByRole("button", { name: "Highlighted", exact: true }).getAttribute("aria-pressed"), "true");
    } else if (target.endsWith("/clean")) {
      await page.getByText("No automated issues found", { exact: true }).waitFor();
      const reportUrl = page.url();
      await page.getByRole("button", { name: "Page settings" }).click();
      await dialog.getByLabel("Page name").fill("Checkout");
      await dialog.getByRole("combobox", { name: "Website type" }).click();
      await page.getByRole("option", { name: "E-commerce" }).click();
      await dialog.getByRole("button", { name: "Monthly" }).click();
      await dialog.getByRole("combobox", { name: "Day of month" }).click();
      await page.getByRole("option", { name: "15th", exact: true }).click();
      await dialog.getByLabel("Time", { exact: true }).fill("12:30");
      await shot("page-settings");
      await dialog.getByRole("button", { name: "Save changes" }).click();
      await dialog.waitFor({ state: "hidden" });
      await page.locator('[data-sonner-toaster][data-x-position="right"]').getByText("Page settings saved").waitFor();
      assert.equal(page.url(), reportUrl);
      assert.equal(await page.locator(".lc-crumbs h1").innerText(), "Checkout");
      await page.goto(reportUrl + "/settings");
      await dialog.waitFor();
      assert.equal(await dialog.getByLabel("Page name").inputValue(), "Checkout");
      assert.equal(await dialog.getByRole("combobox", { name: "Website type" }).innerText(), "E-commerce");
      assert.equal(await dialog.getByRole("combobox", { name: "Day of month" }).innerText(), "15th");
      assert.equal(await dialog.getByLabel("Time", { exact: true }).inputValue(), "12:30");
      await page.keyboard.press("Escape");
      await dialog.waitFor({ state: "hidden" });
      assert.equal(page.url(), reportUrl);
      console.log("Page settings, toast placement and legacy link passed");
    } else {
      await page.locator(".lens-pin").first().waitFor();
      await page.waitForTimeout(900);
      await shot("route-lens");
      assert.equal(await page.locator(".lens-pin").count(), await page.locator(".ld-row").count());
      await page.locator(".lens-pin").nth(3).click();
      await page.waitForTimeout(900);
      await shot("route-lens-pin");
      const targetInView = await page.locator(".lens-spot").evaluate(spot => {
        const rect = spot.getBoundingClientRect();
        const view = spot.closest(".lc-view").getBoundingClientRect();
        return rect.left >= view.left && rect.right <= view.right &&
          rect.top >= view.top && rect.bottom <= view.bottom;
      });
      assert(targetInView, "a pin brings the affected element into view");
      await page.getByRole("button", { name: "Hide findings" }).click();
      await page.waitForTimeout(400);
      await shot("route-expanded");
    }
    console.log(`Scan passed for ${new URL(target).pathname}`);
  }
  if (shots) {
    await page.goto("/routes");
    await page.waitForTimeout(800);
    await shot("pages");
    assert.equal(await page.locator(".project-heading").count(), 2);
    assert.equal(await page.locator(".totals a").count(), 4);
    const timestamps = await page.locator(".page-card-status time").evaluateAll((times) =>
      times.map((time) => {
        const style = getComputedStyle(time);
        const status = time.previousElementSibling.getBoundingClientRect();
        return style.fontWeight === "400" && !style.fontFamily.includes("Mono") &&
          time.getBoundingClientRect().top >= status.bottom;
      })
    );
    assert.deepEqual(timestamps, [true, true, true]);
    await page.goto("/issues");
    await shot("issues");
    await page.goto("/history");
    await shot("history");
    await page.goto("/routes");
    await page.locator(".page-card", { hasText: "/demo" }).getByRole("link").click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(800);
    await shot("route-mobile");
    await page.getByRole("button", { name: "Hide findings" }).click();
    await page.locator(".lens-drawer").waitFor({ state: "hidden" });
    await page.getByRole("button", { name: "Show findings" }).click();
    await page.getByRole("button", { name: /Switch to Light mode/i }).click();
    await page.locator("html.light").waitFor({ state: "attached" });
    await page.waitForTimeout(450);
    await shot("route-mobile-light");
    await page.getByRole("button", { name: "Page settings" }).click();
    await page.waitForTimeout(350);
    await shot("settings-mobile");
    await page.keyboard.press("Escape");
    await page.getByRole("dialog").waitFor({ state: "hidden" });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: /Switch to Dark mode/i }).click();
    await page.locator("html.dark").waitFor({ state: "attached" });
    await page.getByRole("button", { name: "Open navigation" }).click();
    await page.waitForTimeout(500);
    await shot("nav-mobile");
  }
  await page.setViewportSize({width: 1440, height: 900});
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/routes");
  publishSitemap = true;
  const site = new URL(targets[0]).origin;
  const pickerDialog = page.getByRole("dialog");
  const sidebarGroup = page.locator(".ws-panel .ws-group").filter({hasText:new URL(site).host});
  await sidebarGroup.locator(".project-paths a").nth(1).waitFor();
  const groupToggle = sidebarGroup.getByRole("button");
  await groupToggle.click();
  await sidebarGroup.locator(".ws-group-rows").waitFor({state:"hidden"});
  await groupToggle.press("Enter");
  await sidebarGroup.locator(".project-paths a").first().waitFor();
  const recent = page.getByRole("button", {name:"Recent scans",exact:true});
  const recentList = page.locator("#recent-scan-list");
  assert.equal(await recent.getAttribute("aria-expanded"), "false");
  await recentList.waitFor({state:"hidden"});
  assert.equal(await recent.getAttribute("aria-expanded"), "false");
  assert.equal(await recentList.getByRole("link").count(),0);
  await shot("recent-closed");
  await recent.press("Enter");
  await recentList.getByRole("link").first().waitFor();
  assert.equal(await recent.getAttribute("aria-expanded"), "true");
  await page.waitForTimeout(400);
  await shot("recent-open");
  await recent.click();
  await recentList.waitFor({state:"hidden"});
  const projectSection = page.getByRole("region", {name:new URL(site).host, exact:true});
  await projectSection.getByRole("button", {name:"Add pages", exact:true}).click();
  const checkPath = name => pickerDialog.getByRole("checkbox", { name, exact: true });
  await checkPath("/issues").waitFor();
  assert(await checkPath("/issues").isDisabled());
  assert(await checkPath("/clean").isDisabled());
  assert.equal(await checkPath("/products/one").count(), 1);
  assert.equal(await checkPath("/external").count(), 0);
  await pickerDialog.getByRole("searchbox").fill("products");
  await pickerDialog.getByRole("button", { name: "Select matches" }).click();
  await pickerDialog.getByRole("searchbox").fill("");
  assert(await checkPath("/products/one").isChecked());
  assert(await checkPath("/products/two").isChecked());
  assert(!(await checkPath("/unselected").isChecked()));
  await page.waitForTimeout(350);
  assert(await pickerDialog.getByRole("searchbox").evaluate(el => parseFloat(getComputedStyle(el).paddingInlineStart) >= 32));
  await shot("sitemap");
  await checkPath("Monitor selected pages").click();
  await pickerDialog.getByRole("button", { name: "Daily" }).click();
  await pickerDialog.getByLabel("Time").fill("12:30");
  await page.waitForTimeout(350);
  await shot("sitemap-schedule");
  if (shots) {
    await page.setViewportSize({width: 390, height: 844});
    await page.waitForTimeout(350);
    await shot("sitemap-mobile");
    // Switch through the app so native time controls inherit the theme too.
    const themeTab = await context.newPage();
    await themeTab.goto("/routes");
    await themeTab.getByRole("button", { name: /Switch to Light mode/i }).first().click();
    await page.locator("html.light").waitFor({state:"attached"});
    await page.waitForTimeout(650);
    assert.equal(await pickerDialog.getByLabel("Time").evaluate(el => getComputedStyle(el).colorScheme), "light");
    await shot("sitemap-mobile-light");
    await themeTab.close();
    assert(await pickerDialog.evaluate(el => el.scrollWidth === el.clientWidth));
    await page.setViewportSize({width: 1440, height: 900});
  }
  await pickerDialog.getByRole("button", { name: "Add & scan (2)" }).click();
  await pickerDialog.waitFor({state:"hidden"});
  await sidebarGroup.locator(".path-prefix").filter({hasText:"/products"}).waitFor();
  assert.equal(await sidebarGroup.locator(".path-elbow").count(),2);
  assert.equal(await sidebarGroup.locator(".project-paths a").count(),4);
  assert.equal(await sidebarGroup.locator(".project-paths small").count(),0);
  const products = page.locator(".page-card").filter({hasText:"/products/"});
  await products.nth(1).waitFor();
  await products.nth(1).locator("time").waitFor({timeout:60000});
  await products.first().locator("time").waitFor({timeout:60000});
  const owner = await db.prisma.user.findUniqueOrThrow({where:{email}});
  const project = await db.prisma.project.findUniqueOrThrow({
    where: {userId_host:{userId:owner.id, host:new URL(site).host}},
    include: {routes: true},
  });
  assert.deepEqual(project.sitemapUrls, [site + "/directory.xml"]);
  assert.equal(project.routes.length, 4);
  const selected = project.routes.filter(r => r.url.includes("/products/"));
  assert.equal(selected.length, 2);
  for (const route of selected) {
    assert.equal(route.sitemapUrl, site + "/pages.xml.gz");
    assert.equal(route.metadata.frequency, "30 12 * * *");
    assert(route.nextScanAt > new Date());
  }
  const monitored = selected[0];
  const projectMenu = page.getByRole("button",{name:"Project actions for "+new URL(site).host,exact:true});
  const projectAction = async name => {
    await projectMenu.click();
    await page.getByRole("menuitem",{name,exact:true}).click();
  };
  await projectAction("Pause monitoring");
  await page.getByText("Monitoring paused",{exact:true}).first().waitFor();
  await db.prisma.route.update({where:{id:monitored.id}, data:{nextScanAt:new Date(0)}});
  await page.waitForTimeout(4200);
  assert.equal(await db.prisma.scanJob.count({where:{routeId:monitored.id}}),1);
  assert.equal((await db.prisma.route.findUniqueOrThrow({where:{id:monitored.id}})).nextScanAt.getTime(),0);
  await projectAction("Resume monitoring");
  await page.getByText("Monitoring paused",{exact:true}).first().waitFor({state:"hidden"});
  const resumed = await db.prisma.route.findUniqueOrThrow({where:{id:monitored.id}});
  assert(resumed.nextScanAt > new Date());
  assert.deepEqual(resumed.metadata,monitored.metadata);
  assert.equal(await db.prisma.scanJob.count({where:{routeId:monitored.id}}),1);
  console.log("Project pause and resume skipped missed scans and preserved schedules");
  await db.prisma.route.update({where: {id: monitored.id},data:{nextScanAt:new Date(0)}});
  const deadline = Date.now()+60000;
  while ((await db.prisma.scanJob.count({where:{routeId:monitored.id, status:"COMPLETED"}})) < 2) {
    assert(Date.now() < deadline, "scheduled scan should complete");
    await page.waitForTimeout(500);
  }
  assert.equal(await db.prisma.scanJob.count({where:{routeId:monitored.id}}),2);
  await page.goto("/routes/" + monitored.id);
  await page.getByRole("button", {name:"Page settings"}).click();
  const toggle = checkPath("Monitor this page");
  assert(await toggle.isChecked());
  await toggle.click();
  await pickerDialog.getByRole("button", {name:"Save changes"}).click();
  await pickerDialog.waitFor({state:"hidden"});
  assert.equal((await db.prisma.route.findUniqueOrThrow({where:{id:monitored.id}})).nextScanAt,null);
  console.log("Sitemap selection, initial scans, monitoring and opt-out passed");
  await page.getByRole("button", {name:"Page settings"}).click();
  await pickerDialog.getByLabel("Page name").fill("Unsaved draft");
  await pickerDialog.getByRole("button", {name:"Add pages", exact:true}).click();
  const scoped = page.getByRole("dialog", {name:"Choose pages"});
  await scoped.getByRole("button", {name:"Enter path"}).click();
  const manual = page.getByRole("dialog", {name:"Add pages"});
  const pathField = manual.getByLabel("Page or sitemap path");
  await pathField.fill("https://example.org/elsewhere");
  await manual.getByRole("button", {name:"Find pages"}).click();
  await manual.getByRole("alert").filter({hasText:new URL(site).host}).waitFor();
  await pathField.fill("/manual");
  await manual.getByRole("button", {name:"Find pages"}).click();
  assert(await scoped.getByRole("checkbox",{name:"/manual",exact:true}).isChecked());
  await scoped.getByRole("button", {name:"Add only"}).click();
  await scoped.waitFor({state:"hidden"});
  const settings = page.getByRole("dialog", {name:"Page settings"});
  assert.equal(await settings.getByLabel("Page name").inputValue(), "Unsaved draft");
  await settings.getByRole("button",{name:"Cancel"}).click();
  assert.equal(await db.prisma.route.count({where:{projectId:project.id,url:site+"/manual"}}),1);
  console.log("Project header and Page settings additions passed");
  const manualPage = await db.prisma.route.findFirstOrThrow({where:{projectId:project.id,url:site+"/manual"}});
  await page.goto("/routes/"+manualPage.id);
  holdCapture = {started:Promise.withResolvers(),release:Promise.withResolvers()};
  try {
    await page.getByRole("button",{name:"Scan page",exact:true}).click();
    await Promise.race([holdCapture.started.promise,page.waitForTimeout(15000).then(()=>{throw Error("Capture did not start")})]);
    await page.getByRole("button",{name:"Pause scan",exact:true}).click();
    await page.getByRole("button",{name:"Resume scan",exact:true}).waitFor();
  } finally {
    holdCapture.release.resolve();
    holdCapture = undefined;
  }
  await page.reload();
  await page.getByRole("button",{name:"Resume scan",exact:true}).waitFor();
  const interrupted = await db.prisma.scanJob.findFirstOrThrow({where:{routeId:manualPage.id}});
  assert(interrupted.paused && interrupted.revision === 1);
  await page.goto("/history");
  await page.locator(".row",{hasText:"/manual"}).getByText("Paused",{exact:true}).waitFor();
  await page.goto("/routes");
  const manualCard = page.locator(".page-card",{hasText:site+"/manual"});
  await manualCard.getByRole("button",{name:"Resume scan",exact:true}).click();
  await manualCard.locator("time").waitFor({timeout:60000});
  const finished = await db.prisma.scanJob.findUniqueOrThrow({where:{id:interrupted.id}});
  assert(!finished.paused && finished.status === "COMPLETED");
  assert.match(finished.thumbnailUrl, /_thumb\.webp$/);
  const preview = manualCard.locator(".page-thumb img");
  await preview.scrollIntoViewIfNeeded();
  assert.equal(await preview.getAttribute("src"), finished.thumbnailUrl);
  assert.deepEqual(await preview.evaluate(async (img) => {
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }), [480, 300]);
  assert.equal((await fetch(origin + finished.thumbnailUrl)).status, 401);
  console.log("Project preview loaded at card resolution and required authentication");
  assert.equal(await db.prisma.scanJob.count({where:{routeId:manualPage.id}}),1);
  console.log("Paused an active scan, reloaded, resumed from a card and completed the same run");
  await manualCard.getByRole("button",{name:/Page actions/}).click();
  await page.getByRole("menuitem",{name:"Delete page"}).click();
  const typeConfirmation = async (dialog, kind) => {
    const input = dialog.getByRole("textbox");
    const action = dialog.getByRole("button",{name:"Delete "+kind,exact:true});
    const phrase = "Yes I want to delete this "+kind;
    assert.equal(await input.inputValue(),"");
    assert(await action.isDisabled());
    for (const wrong of [phrase.toLowerCase(),phrase+" ",phrase.slice(0,-1), "Yes I want to delete this "+(kind === "page" ? "project" : "page")]) {
      await input.fill(wrong);
      assert(await action.isDisabled());
    }
    await input.fill(phrase);
    assert(await action.isEnabled());
  };
  const confirmPage = page.getByRole("dialog",{name:"Delete page?"});
  await typeConfirmation(confirmPage,"page");
  await confirmPage.getByRole("button",{name:"Cancel"}).click();
  await confirmPage.waitFor({state:"hidden"});
  await manualCard.getByRole("button",{name:/Page actions/}).click();
  await page.getByRole("menuitem",{name:"Delete page"}).click();
  await typeConfirmation(confirmPage,"page");
  await confirmPage.getByRole("button",{name:"Delete page"}).click();
  await manualCard.waitFor({state:"hidden"});
  assert.equal(await db.prisma.scanJob.count({where:{id:finished.id}}),0);
  assert.equal(await db.prisma.route.count({where:{projectId:project.id}}),4);
  const previewPath = "accessibility-reports/screenshots/"+finished.thumbnailUrl.split("/").pop();
  const capturePath = "accessibility-reports/screenshots/"+finished.screenshotUrl.split("/").pop();
  const cleanupDeadline=Date.now()+15000;
  while(await db.prisma.pendingCaptureDeletion.count({where:{url:finished.screenshotUrl}})) {
    assert(Date.now()<cleanupDeadline,"capture cleanup took too long");
    await page.waitForTimeout(250);
  }
  await assert.rejects(access(previewPath),{code:"ENOENT"});
  await assert.rejects(access(capturePath),{code:"ENOENT"});
  console.log("Page deletion, cancellation and captured file cleanup passed");
  // Recreate an interruption between capture and scoring for the fixture.
  const issuePage = project.routes.find(route=>route.url===site+"/issues");
  const captured = await db.prisma.scanJob.findFirstOrThrow({
    where:{routeId:issuePage.id,status:"COMPLETED"},
  });
  await db.prisma.scanJob.update({
    where:{id:captured.id},data:{status:"SCAN_COMPLETE",completedAt:null,paused:true,revision:1},
  });
  await page.goto("/routes/"+issuePage.id);
  await page.getByRole("button",{name:"Resume scan",exact:true}).click();
  await page.locator(".ld-row").first().waitFor({timeout:60000});
  const rescored = await db.prisma.scanJob.findUniqueOrThrow({where:{id:captured.id}});
  assert.equal(rescored.status,"COMPLETED");
  assert.equal(rescored.screenshotUrl,captured.screenshotUrl);
  console.log("Resumed scoring from an existing capture");
  await page.goto("/routes");
  const guestEmail = `smoke-${randomUUID()}@example.test`;
  const guest = await browser.newPage({baseURL:origin});
  try {
    await guest.goto("/sign-up");
    await guest.locator('[name="name"]').fill("Second Tester");
    await guest.locator('[name="email"]').fill(guestEmail);
    await guest.locator('[name="password"]').fill(password);
    await guest.locator('[name="confirmPassword"]').fill(password);
    await guest.locator('button[type="submit"]').click();
    await guest.waitForURL("**/routes");
    await guest.getByRole("button",{name:"Add page",exact:true}).first().click();
    const dialog = guest.getByRole("dialog");
    await dialog.getByLabel("URL").fill(site+"/directory.xml");
    await dialog.getByRole("button", {name:"Find pages"}).click();
    const entry = dialog.getByRole("checkbox",{name:"/products/one", exact:true});
    await entry.waitFor();
    assert(await entry.isEnabled());
    await entry.click();
    await dialog.getByRole("button", {name:"Add only"}).click();
    await dialog.waitFor({state:"hidden"});
    assert.equal(await guest.locator(".page-card").count(),1);
    const guestPage = await db.prisma.route.findFirstOrThrow({where:{user:{email:guestEmail}}});
    assert.notEqual(guestPage.projectId,project.id);
    assert.equal(guestPage.nextScanAt,null);
    await projectAction("Delete project");
    const confirmProject = page.getByRole("dialog",{name:"Delete project?"});
    await confirmProject.getByText(/all 4 pages/).waitFor();
    await typeConfirmation(confirmProject,"project");
    await shot("delete-project");
    await confirmProject.getByRole("button",{name:"Delete project"}).click();
    await confirmProject.waitFor({state:"hidden"});
    await projectMenu.waitFor({state:"hidden"});
    assert.equal(await db.prisma.project.count({where:{id:project.id}}),0);
    assert.equal(await db.prisma.scanJob.count({where:{routeId:{in:project.routes.map(r=>r.id)}}}),0);
    assert.equal(await db.prisma.route.count({where:{id:guestPage.id}}),1);
    await guest.goto("/routes/"+guestPage.id+"?settings=1");
    await guest.getByRole("button",{name:"Delete page",exact:true}).click();
    const last = guest.getByRole("dialog",{name:"Delete page?"});
    await last.getByText(/last page/).waitFor();
    await typeConfirmation(last,"page");
    await last.getByRole("textbox").press("Enter");
    await guest.waitForURL("**/routes");
    assert.equal(await db.prisma.project.count({where:{id:guestPage.projectId}}),0);
    console.log("Project deletion, last page removal and second account isolation passed");
  } finally {
    await guest.close();
    await db.prisma.route.deleteMany({where:{user:{email:guestEmail}}});
    await db.prisma.user.deleteMany({where:{email:guestEmail}});
  }

} finally {
  await browser.close();
  fixture.close();
  const user = await db.prisma.user.findUnique({ where: { email } });
  if (user) {
    const where = { userId: user.id };
    const jobs = await db.prisma.scanJob.findMany({ where });
    for (const job of jobs) {
      for (const src of [job.screenshotUrl, job.thumbnailUrl, job.violationsScreenshotUrl]) {
        if (src && /^\/api\/screenshots\/[a-z0-9_-]+\.(?:png|webp)$/.test(src)) {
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
