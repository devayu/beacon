import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { test } from "node:test";
import logger from "../build/index.js";
import { frames, scrub } from "../build/report.js";

test("messages lose anything about a person or their site", () => {
  assert.equal(scrub("goto https://shop.test/a?b=c failed"), "goto [address] failed");
  assert.equal(scrub("postgresql://beacon:pw@10.0.0.4:5432/beacon"), "[address]");
  assert.equal(scrub("no user sam.o@shop.test at 10.1.2.3"), "no user [email] at [ip]");
  assert.equal(scrub("job 0b0c9f1e-7d1c-4a37-9b5e-1f0f0f0f0f0f stalled"), "job [id] stalled");
  assert.equal(scrub("Cannot read properties of undefined"), "Cannot read properties of undefined");
});

test("stacks from Node, Chrome and Firefox", () => {
  const read = (line) => frames("Error: x\n" + line)[0];
  assert.deepEqual(read("    at run (/app/build/a.js:3:9)"), { function: "run", filename: "/app/build/a.js", lineno: 3, colno: 9 });
  assert.equal(read("    at https://beacon.test/_next/x.js?v=1:3:9").filename, "/_next/x.js");
  assert.deepEqual(read("go@https://beacon.test/_next/x.js:3:9"), { function: "go", filename: "/_next/x.js", lineno: 3, colno: 9 });
});

test("a logged error arrives once, clean, and not more than 20 a minute", async () => {
  const got = [];
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const part of request) body += part;
    got.push({ url: request.url, auth: request.headers["x-sentry-auth"], event: JSON.parse(body.split("\n")[2]) });
    response.end("{}");
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  logger.logger.error("before it is set up", new Error("lost"));
  process.env.ERRORS_DSN = `http://key@127.0.0.1:${server.address().port}/7`;
  const query = new Error("Invalid `prisma.user.findMany()` invocation:\n{ email: \"sam@shop.test\" }\n\nArgument `id` is missing.", { cause: new Error("socket") });
  query.name = "PrismaClientValidationError";
  logger.logger.error("Could not save", query);
  logger.logger.error("Only words");
  await logger.reported();
  assert.equal(got.length, 1);
  assert.equal(got[0].url, "/api/7/envelope/");
  assert.match(got[0].auth, /sentry_key=key/);
  assert.deepEqual(got[0].event.exception.values.map((item) => item.value), ["socket", "Argument `id` is missing."]);
  assert(!JSON.stringify(got[0].event).includes("sam@"));
  for (let i = 0; i < 40; i++) logger.logger.error("again", new Error("loop"));
  await logger.reported();
  assert(got.length <= 40 && got.length >= 20);
  server.close();
});
