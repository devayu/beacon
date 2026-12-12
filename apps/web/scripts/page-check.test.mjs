import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import { findingZoom, pinPlacement } from "../lib/pin-placement.ts";
import { checkPage } from "../lib/check-page.ts";
import { registerRouteSchema } from "../lib/zod-schemas.ts";
import { cardTitle, groupByProject, pageTree } from "../lib/url.ts";

test("bare domains default to HTTPS and preserve paths, queries and fragments", () => {
  const parse = (url) => registerRouteSchema.parse({ url }).url;
  assert.equal(parse(" ayushmaurya.in "), "https://ayushmaurya.in/");
  assert.equal(parse("EXAMPLE.com/a?q=1#top"), "https://example.com/a?q=1#top");
  assert.equal(parse("http://example.com"), "http://example.com/");
  assert.equal(parse("localhost:3001/demo"), "http://localhost:3001/demo");
  for (const invalid of [
    "",
    "not a site",
    "https://",
    "/pricing",
    "file:///a",
    "ftp://example.org",
    "user:password@example.org",
  ]) {
    assert.equal(
      registerRouteSchema.safeParse({ url: invalid }).success,
      false,
    );
  }
});

test("project grouping keeps each host and port separate", () => {
  const pages = [
    "https://example.org/a",
    "https://example.org/b",
    "https://shop.example.org/",
    "https://example.org:8080/",
  ].map((url) => ({ url }));
  assert.deepEqual(
    groupByProject(pages).map(([name, list]) => [name, list.length]),
    [
      ["example.org", 2],
      ["shop.example.org", 1],
      ["example.org:8080", 1],
    ],
  );
});

test("non-public addresses and embedded credentials never qualify as public pages", async () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "169.254.169.254",
    "[::1]",
    "[::ffff:127.0.0.1]",
    "user@example.org",
  ]) {
    assert.match(await checkPage(`http://${address}/`), /public web page/);
  }
});

test("development fixture checks use the exact path and validate redirects", async (t) => {
  const server = createServer((request, response) => {
    if (request.url === "/redirect")
      response.writeHead(302, { Location: "/page?test=1" });
    else if (request.url === "/loop")
      response.writeHead(302, { Location: "/loop" });
    else if (request.url === "/private")
      response.writeHead(302, { Location: "http://10.0.0.1/" });
    else if (request.url === "/restricted") response.writeHead(403);
    else if (request.url === "/error") response.writeHead(503);
    else if (request.url !== "/page?test=1") response.writeHead(404);
    response.end();
  });
  const previous = { ...process.env };
  t.after(() => {
    server.close();
    for (const key of ["NODE_ENV", "BETTER_AUTH_URL"]) {
      if (previous[key] === undefined) delete process.env[key];
      else process.env[key] = previous[key];
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const origin = `http://localhost:${server.address().port}`;
  process.env.NODE_ENV = "development";
  process.env.BETTER_AUTH_URL = "http://localhost:3001";
  assert.equal(await checkPage(origin + "/redirect"), null);
  assert.match(await checkPage(origin + "/missing"), /not found/);
  assert.match(await checkPage(origin + "/private"), /public web page/);
  assert.match(await checkPage(origin + "/loop"), /Too many redirects/);
  assert.match(await checkPage(origin + "/restricted"), /blocked access/);
  assert.match(await checkPage(origin + "/error"), /server error/);
  process.env.NODE_ENV = "production";
  assert.ok(await checkPage(origin + "/redirect"));
});

test("page tree keeps real pages, missing parents and URL variants distinct", () => {
  const paths = ["/labs/fizzerama", "/labs", "/", "/work/apps/item", "/labs/?view=1", "/labs/fizz%2Fmore"];
  const pages = paths.map((path) => ({ id: path, url: "https://example.com" + path }));
  const tree = pageTree(pages);
  assert.equal(tree.get("/").pages[0].label, "/");
  const labs = tree.get("/labs");
  assert.deepEqual(labs.pages.map(({ label }) => label), ["/labs", "/labs/?view=1"]);
  const child = labs.children.get("/fizzerama");
  assert.equal(child.pages[0].label, "/fizzerama");
  assert.equal(child.pages[0].page.id, "/labs/fizzerama");
  assert.equal(labs.children.get("/fizz%2Fmore").pages.length, 1);
  const work = tree.get("/work");
  assert.deepEqual(work.pages, []);
  assert.equal(work.children.get("/apps").children.get("/item").path, "/work/apps/item");
});

test("nested page titles keep their directory even when a sibling is on another page", () => {
  const name = "example.com/labs/fizzerama/how";
  const url = "https://" + name + "?view=1";
  assert.deepEqual(cardTitle({ url, name }), { prefix: "/labs/fizzerama", label: "/how?view=1" });
  assert.deepEqual(cardTitle({ url, name: "Guide", customName: "Guide" }), { prefix: "", label: "Guide" });
});

test("finding zoom preserves context and keeps pins off the target", () => {
  const small = { x: 0, y: 0, w: 12, h: 12, pw: 1440, ph: 4000 };
  assert.equal(findingZoom(small, 900, 600), 300);
  assert.equal(findingZoom({...small, w: 1440}, 900, 600), 100);
  assert.equal(findingZoom({...small, w: 600}, 900, 600), 155);
  assert.equal(findingZoom({...small, h: 450}, 900, 600), 125);
  const pin = pinPlacement(1440, small)(small);
  assert(parseFloat(pin.left) * 14.4 > small.w + 25);
  assert(pin.leader);
});
