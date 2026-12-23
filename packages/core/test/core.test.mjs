import assert from "node:assert/strict";
import { test } from "node:test";
import core from "../build/index.js";
import vault from "../build/vault.js";

const { pageScore, siteScore, statusWhenFound, statusWhenGone, compareSignatures, evaluateGate, defaultGate, criteriaFromTags, criteriaFor, importSteps, fillTemplate, looksRisky, matchesPath, hostAllowed, allows, manualChecks, criteria } = core;

test("score", () => {
  assert.equal(pageScore([]), 100);
  assert.equal(pageScore([{ impact: "CRITICAL", count: 1 }]), 88);
  assert.equal(pageScore([{ impact: "CRITICAL", count: 5 }]), 82);
  assert.equal(pageScore(Array(20).fill({ impact: "CRITICAL", count: 9 })), 0);
  assert.equal(siteScore([{ score: 100 }, { score: 40, high: true }, { score: null }]), 60);
  assert.equal(siteScore([]), null);
});

test("issue lifecycle", () => {
  assert.equal(statusWhenFound("RESOLVED", { newElements: false }), "REOPENED");
  assert.equal(statusWhenFound("PENDING_VERIFICATION", { newElements: false }), "REOPENED");
  assert.equal(statusWhenFound("IN_PROGRESS", { newElements: true }), "IN_PROGRESS");
  assert.equal(statusWhenFound("ACCEPTED_RISK", { newElements: false }), "ACCEPTED_RISK");
  assert.equal(statusWhenFound("FALSE_POSITIVE", { newElements: true }), "REOPENED");
  assert.equal(statusWhenGone("IN_PROGRESS"), "RESOLVED");
  assert.equal(statusWhenGone("ACCEPTED_RISK"), "ACCEPTED_RISK");
  assert.deepEqual(compareSignatures(["a", "b"], ["b", "c", "c"]), { added: 1, resolved: 1, unchanged: 1 });
});

test("gate fails on regressions, low scores and pages it could not check", () => {
  assert.equal(evaluateGate(defaultGate, { added: { MINOR: 40, MODERATE: 3 }, score: 10 }).passed, true);
  assert.equal(evaluateGate(defaultGate, { added: { SERIOUS: 1 }, score: 99 }).passed, false);
  assert.equal(evaluateGate({ ...defaultGate, minScore: 80 }, { added: {}, score: 79 }).passed, false);
  assert.equal(evaluateGate(defaultGate, { added: {}, score: 100, incomplete: 1 }).passed, false);
});

test("wcag", () => {
  assert.deepEqual(criteriaFromTags(["wcag2aa", "wcag143", "wcag1410", "cat.color"]), ["1.4.3", "1.4.10"]);
  assert.equal(criteria.length, 86);
  assert.equal(criteriaFor("wcag20-a").length, 24);
  assert.equal(criteriaFor("wcag22-aa").length, 55);
  assert.equal(new Set(manualChecks("wcag22-aa").map((c) => c.key)).size, 14 + 55);
});

test("recordings become steps and never keep a password", () => {
  const chrome = importSteps(JSON.stringify({ steps: [
    { type: "setViewport" }, { type: "navigate", url: "https://a.test/" },
    { type: "click", selectors: [["aria/Add"], ["#add"]] },
    { type: "change", value: "hunter2", selectors: [["#password"]] }, { type: "customStep" },
  ] }));
  assert.deepEqual(chrome.steps.map((s) => [s.action, s.target ?? s.value]), [["goto", "https://a.test/"], ["click", "#add"], ["fill", "#password"], ["scan", undefined]]);
  assert.equal(chrome.steps[2].value, "{{password}}");
  assert.deepEqual(chrome.skipped, ["customStep"]);
  const script = importSteps(`await page.goto('https://a.test/');
    await page.getByRole('button', { name: 'Add to "cart"' }).click();
    await page.getByLabel('Email').fill('a@b.c');
    await page.getByRole('textbox', { name: 'Password' }).fill('hunter2');
    await page.evaluate(() => fetch('x'));`);
  assert.equal(script.steps[1].target, 'role=button[name="Add to \\"cart\\""]');
  assert.equal(script.steps[2].target, "label=Email");
  assert(!JSON.stringify(script).includes("hunter2"));
  assert.equal(script.skipped.length, 1);
  assert("error" in importSteps("hello"));
});

test("templates, guards and matching", () => {
  assert.equal(fillTemplate("{{ user }}!", { user: "$&" }), "$&!");
  assert.throws(() => fillTemplate("{{nope}}", {}));
  assert.throws(() => fillTemplate("{{constructor}}", {}));
  assert(looksRisky("Place your order") && looksRisky("Delete") && !looksRisky("Add to cart"));
  assert(matchesPath("/products/42", "/products/:id") && !matchesPath("/products/42/edit", "/products/:id"));
  assert(matchesPath("/account/a/b", "/account/*") && !matchesPath("/x", "/account/*"));
  assert(hostAllowed("a.test.com", ["*.test.com"]) && !hostAllowed("eviltest.com", ["*.test.com"]) && !hostAllowed("test.com.evil", ["test.com"]));
  assert(allows("DEVELOPER", "scan") && !allows("VIEWER", "scan") && !allows("DEVELOPER", "secrets"));
});

test("vault binds a value to its owner", () => {
  process.env.BEACON_VAULT_KEY = "x".repeat(32);
  const sealed = vault.seal("s3cret", "profile:1");
  assert.equal(vault.open(sealed, "profile:1"), "s3cret");
  assert.throws(() => vault.open(sealed, "profile:2"));
  delete process.env.BEACON_VAULT_KEY;
  process.env.NODE_ENV = "production";
  assert.equal(vault.vaultReady(), false);
  assert.throws(() => vault.seal("a", "b"));
});

test("signatures survive markup moving", () => {
  const names = (...html) => vault.elementSignatures("label", html.map((item) => ({ html: item })));
  const all = names('<button>Save</button>', '<input name="email">', '<li>3 items</li>');
  assert.deepEqual(names('<input name="email" class="wide">', '<li class="x">41 items</li>'), all.slice(1));
  assert.notDeepEqual(names('<input name="phone">'), names('<input name="email">'));
  const same = names("<input>", "<input>", "<input>");
  assert.equal(new Set(same).size, 3);
  assert.deepEqual(names("<input>", "<input>"), same.slice(0, 2));
});
