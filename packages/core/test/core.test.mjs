import assert from "node:assert/strict";
import { test } from "node:test";
import core from "../build/index.js";
import vault from "../build/vault.js";

const { pageScore, siteScore, statusWhenFound, statusWhenGone, compareSignatures, evaluateGate, defaultGate, criteriaFromTags, criteriaFor, importSteps, fillTemplate, looksRisky, matchesPath, hostAllowed, allows, manualChecks, criteria, voiceClips, voiceScript, voiceTimings } = core;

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

test("voice clips", () => {
  const line = (text, role = "") => ({ text, role });
  assert.deepEqual(voiceClips([]), []);
  const long = "Word" + " word".repeat(29);
  const lines = [line(long), ...Array(12).fill(line(long))];
  const starts = voiceClips(lines);
  assert.equal(starts[0], 0);
  assert.equal(starts[1], 1, "the first clip is short");
  assert(starts.length > 3 && starts.length < 8);
  // A change near the top leaves the clips after a later heading as they were.
  const page = [...Array(6).fill(line(long)), line("Prices", "heading 2"), ...Array(9).fill(line(long))];
  const texts = (all) => voiceClips(all).map((from, i, each) => voiceScript(all.slice(from, each[i + 1])).text);
  const before = texts(page);
  const after = texts([page[0], line("New"), ...page.slice(1)]);
  assert.equal(after.at(-1), before.at(-1));
});

test("voice script and timings", () => {
  const script = voiceScript([{ text: "Hi [shouts] 👋 there", role: "link" }, { text: "Done.", role: "" }, { text: "[]", role: "button" }]);
  assert.equal(script.text, "Hi shouts 👋 there, link.\n\nDone.\n\nbutton.");
  assert.equal(script.length, [...script.text].length);
  const wrapped = [{ text: "Read the", role: "" }, { text: "privacy policy", role: "link" }, { text: "for more.", role: "" }, { text: "Home", role: "link" }];
  assert.equal(voiceScript(wrapped).text, "Read the privacy policy, link, for more.\n\nHome, link.");
  assert.deepEqual(voiceClips([{ text: "word ".repeat(40) + "their", role: "" }, { text: "services.", role: "" }]), [0]);
  const starts = Array.from({ length: script.length }, (_, i) => i);
  const [first, second] = voiceTimings(script, starts, starts.map((at) => at + 1));
  assert.deepEqual(first.words, [2, 9, 11, 17]);
  assert.equal(first.end, 24);
  assert.equal(second.start, 26);
  const spread = voiceTimings(script, [0], [20]);
  assert.equal(spread.at(-1).end, 20);
  assert(spread[1].start > spread[0].end - 0.001);
});
