// Compares what a sighted person sees with what the screen reader says.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { pages, render } from "/bench/pages.mjs";
const load = createRequire("/app/x.js"), { chromium } = load("playwright"), { orca } = load("@guidepup/guidepup"), cmd = orca.keyboardCommands;
const types = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".gif": "image/gif" };
const server = createServer((q, r) => { const path = normalize(decodeURIComponent(new URL(q.url, "http://x").pathname)); try {
  let body; if (path.startsWith("/own/")) { const [, , id, kind] = path.split("/"); body = render(pages.find(p => p.id === id), kind); }
  else if (path.startsWith("/WAI/content-assets/wcag-act-rules/")) body = readFileSync(join("/cache/w3c", path.slice(4))); else if (path.startsWith("/gds/")) body = readFileSync(join("/cache", path)); else throw 0;
  r.setHeader("content-type", types[extname(path)] ?? "text/html; charset=utf-8"); r.end(body); } catch { r.writeHead(404).end(); } }).listen(8080);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const noise = /^(tab|return|space|escape|browse mode|focus mode|.* - chromium.*)$/i;
const orcaCall = (method, ...args) => execFileSync("gdbus", ["call", "--session", "--dest", "org.gnome.Orca1.Service", "--object-path", "/org/gnome/Orca1/Service/SpeechPresenter", "--method", "org.gnome.Orca1.SpeechPresenter." + method, ...args]).toString();
const lines = () => { try { return readFileSync("/tmp/speech.jsonl", "utf8").split("\n").filter(l => l.endsWith("}")).map(l => JSON.parse(l)).filter(l => l.kind === "speech").map(l => l.text); } catch { return []; } };
// Runs one Orca action and returns what it said, without the echo of the key.
async function say(action, echo, quiet = 450) {
  const from = lines().length; await action();
  let n = from, last = Date.now(); const start = last;
  while (Date.now() - last < quiet && Date.now() - start < 15000) { await sleep(30); const m = lines().length; if (m !== n) { n = m; last = Date.now(); } }
  const all = lines().slice(from).map(s => s.trim());
  return all.slice(echo ? all.findIndex(p => p.toLowerCase() === echo) + 1 : 0).filter(s => s && s !== "\ufffc" && !noise.test(s));
}
const quietly = { capture: false }, echoes = { Tab: "tab", Enter: "return", Space: "space" };
const press = k => say(() => orca.press(k, quietly), echoes[k], k === "Tab" ? 350 : 700);
const words = s => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const says = (speech, text) => { const all = " " + words(speech.join(" ")) + " ", want = words(text).split(" ").filter(Boolean); return !want.length || want.filter(w => all.includes(" " + w + " ")).length / want.length > 0.6; };
const role = /\b(button|link|check ?box|radio|entry|text|password|combo box|list ?box|menu|tab|slider|switch|spin|toggle|heading|image|tree|editable|option|date|video|audio|opens|table|dialog|frame|scroll)\b/i;
const state = /\b(expanded|collapsed|pressed|not pressed|checked|not checked|selected|not selected|on|off|opens|invalid)\b/i;

const eye = page => page.evaluate(() => {
  const out = [], walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), blocks = new Map();
  const isBlock = e => !/^inline/.test(getComputedStyle(e).display) || e === document.body;
  while (walker.nextNode()) { const node = walker.currentNode, text = node.data.replace(/\s+/g, " ").trim(), el = node.parentElement;
    if (!text || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TEXTAREA|TITLE)$/.test(el.tagName) || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const range = document.createRange(); range.selectNodeContents(node); const r = range.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.right < 0 || r.bottom < 0) continue;
    let block = el; while (!isBlock(block)) block = block.parentElement; const s = getComputedStyle(el);
    const part = { text, x: r.x, y: r.y, r: r.right, b: r.bottom, size: parseFloat(s.fontSize), bold: +s.fontWeight >= 600, control: !!el.closest("a,button,label,select,input,summary,[role=button],[role=link],[role=tab],[tabindex]"), fixed: (() => { for (let e = el; e; e = e.parentElement) if (/fixed|sticky|absolute/.test(getComputedStyle(e).position)) return true; return false; })(), afterBreak: node.previousSibling?.nodeName === "BR" };
    const b = blocks.get(block); if (b) { b.text += " " + text; b.x = Math.min(b.x, part.x); b.y = Math.min(b.y, part.y); b.r = Math.max(b.r, part.r); b.b = Math.max(b.b, part.b); b.bold &&= part.bold; b.size = Math.min(b.size, part.size); b.control ||= part.control; if (part.afterBreak) b.lines.push(text); }
    else { const n = { ...part, lines: [text] }; blocks.set(block, n); out.push(n); } }
  const parents = []; for (const [block, n] of blocks) { let i = parents.indexOf(block.parentElement); if (i < 0) i = parents.push(block.parentElement) - 1; n.parent = i; } return out; });
const controls = page => page.evaluate(() => { let n = 0; for (const e of document.querySelectorAll("a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]")) if (e.tabIndex >= 0 && !e.disabled && e.checkVisibility({ visibilityProperty: true })) e.dataset.ear = n++; return n; });
const look = (page, i) => page.evaluate(i => { const e = document.querySelector(`[data-ear="${i}"]`); if (!e) return ""; const s = getComputedStyle(e); return [s.backgroundColor, s.color, s.borderColor, s.backgroundImage, s.fontWeight, e.textContent].join("|"); }, i);

process.env.ORCA_TEST_RPC_SECRET = "bench";
let browser, page, restarts = 0;
async function start() {
  await orca.start(quietly);
  orcaCall("ToggleMonitor", "false"); orcaCall("SetLogFileForTesting", "bench", "/tmp/speech.jsonl");
  browser = await chromium.launch({ headless: false, args: ["--force-renderer-accessibility", "--no-sandbox", "--disable-gpu", "--disable-infobars"], ignoreDefaultArgs: ["--enable-automation"] });
  page = await (await browser.newContext({ viewport: null })).newPage(); page.setDefaultTimeout(5000);
  page.on("dialog", d => d.dismiss().catch(() => {}));
  for (let i = 0; i < 10; i++) { await page.goto("data:text/html,<title>w</title><h1>Warm up</h1><p>Ready</p>"); await page.bringToFront(); if ((await readAll()).some(p => /Ready/.test(p))) break; }
}
// A page can make Orca stop answering. Without this, every later page fails too.
async function restart() { restarts++; await browser.close().catch(() => {}); try { execFileSync("pkill", ["-9", "-x", "orca"]); } catch {} await Promise.race([orca.stop().catch(() => {}), sleep(8000)]); await start(); }
await start();
async function readAll() {
  const read = await say(() => orca.perform(cmd.CaretNavigator.StartOfFile, quietly));
  // Something moving on the page can cut the reading short: go on from there.
  for (let i = 0, before = ""; i < 40; i++) { const more = await say(() => orca.perform(cmd.SayAllPresenter.SayAll, quietly)); if (!more.length || more.join() === before) break; before = more.join(); read.push(...(more[0] === read.at(-1) ? more.slice(1) : more)); if (more.length < 3 && i) break; }
  return read;
}
async function open(url, read = true) {
  await page.goto(url); await page.bringToFront(); await sleep(700);
  if (!read) return;
  return readAll();
}

async function check(test, interact) {
  const found = [], add = (sc, what, where) => found.push({ sc, what, where: where?.slice(0, 80) });
  const url = test.path.startsWith("http") ? test.path : "http://127.0.0.1:8080" + test.path, read = await open(url), seen = await eye(page);
  if (!read.length && seen.length) return { ...test, read, error: "nothing spoken" };
  const spokenAt = text => { const w = words(text); return read.findIndex((p, i) => words(p) && !/^document web/.test(read[i + 1] ?? "") && (words(p) === w || words(p).startsWith(w) || w.startsWith(words(p)) && words(p).length > 3)); };
  const flow = seen.filter(t => !t.fixed), plain = flow.filter(t => !t.control).map(t => t.size).sort((a, b) => a - b), body = plain[plain.length >> 1] ?? 16;
  // Looks like a heading, isn't called one.
  for (const [i, t] of flow.entries()) { const next = flow[i + 1]; if (t.control || t.text.length > 80 || !next || next.y < t.b - 2 || /[.,:;]$/.test(t.text) || !/\p{L}{2}/u.test(t.text)) continue;
    if (!(t.bold || t.size >= body * 1.3) || !(next.size < t.size || !next.bold) || next.text.length < t.text.length || Math.abs(next.x - t.x) > 40) continue;
    const at = spokenAt(t.text); if (at < 0) continue; let end = at + 1; while (end < read.length && !flow.some(o => o !== t && words(o.text).startsWith(words(read[end])))) end++;
    if (!read.slice(Math.max(0, at - 1), end).some(p => /^(heading \d|caption|term|legend|panel|group|.*\b(column|row) header)/i.test(p))) add("1.3.1", "Looks like a heading, not called one", t.text); }
  // Seen in one order, read in another.
  const placed = flow.map(t => ({ ...t, at: spokenAt(t.text) })).filter(t => t.at >= 0 && words(t.text).length > 3 && read.filter(p => { const a = words(p), b = words(t.text); return a && (a === b || a.startsWith(b) || b.startsWith(a) && a.length > 3); }).length === 1 && flow.filter(o => words(o.text) === words(t.text)).length === 1);
  outer: for (const a of placed) for (const b of placed) { if (a.parent !== b.parent) continue; const over = Math.min(a.r, b.r) - Math.max(a.x, b.x); if (a.b <= b.y + 1 && a.at > b.at && over > 0.6 * Math.min(a.r - a.x, b.r - b.x) && Math.abs(a.x - b.x) < 8) { add("1.3.2", "Read in a different order than shown", `${b.text} / ${a.text}`); break outer; } }
  // Three or more side by side, read right to left.
  const across = []; for (const t of placed) { const row = across.find(x => x[0].parent === t.parent && Math.abs(x[0].y - t.y) < 4); row ? row.push(t) : across.push([t]); }
  for (const row of across) { row.sort((a, b) => a.x - b.x); if (row.length >= 3 && row.every((t, i) => !i || t.at < row[i - 1].at)) { add("1.3.2", "Read in a different order than shown", row.map(t => t.text).join(" / ")); break; } }
  // Looks like a table or a list, isn't called one.
  if (!read.some(p => /^(table|grid|layout)\b|table with \d/i.test(p))) { const rows = []; for (const t of flow) { const row = rows.find(r => Math.abs(r[0].y - t.y) < 4); row ? row.push(t) : rows.push([t]); }
    const grid = rows.filter(r => r.length >= 2).map(r => r.sort((a, b) => a.x - b.x)); if (grid.length >= 3 && grid.every(r => r.length === grid[0].length && r.every((c, i) => Math.abs(c.x - grid[0][i].x) < 6 && c.text.length < 40 && !c.control))) add("1.3.1", "Looks like a table, not called one", grid[0].map(c => c.text).join(" | ")); }
  if (!read.some(p => /^list with|^•/i.test(p))) { const mark = /^\s*([-•*–·‣◦]|\d+[.)])\s*\S/; const items = flow.flatMap(t => t.lines).filter(l => mark.test(l)); if (items.length >= 3) add("1.3.1", "Looks like a list, not called one", items[0]); }

  const n = Math.min(await controls(page), interact ? 8 : 0), tab = {};
  let dirty = false;
  for (let i = 0; i < n; i++) try {
    if (dirty) { await open(url, false); await controls(page); dirty = false; }
    const box = await page.evaluate(i => { const e = document.querySelector(`[data-ear="${i}"]`); if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, r: r.right, b: r.bottom, tag: e.tagName, type: e.type, name: e.name, href: e.getAttribute("href"), text: (e.innerText || e.getAttribute("aria-label") || e.id || "").trim() }; }, i);
    if (!box) continue;
    // Stand on the control before this one, then press Tab for real.
    await page.evaluate(i => {
      let from = document.querySelector(`[data-ear="${i - 1}"]`);
      if (!from) { from = document.createElement("span"); from.tabIndex = -1; from.dataset.start = ""; document.body.prepend(from); }
      from.focus();
    }, i);
    await sleep(120); let focus = await press("Tab");
    const landed = await page.evaluate(i => { document.querySelector("[data-start]")?.remove(); return document.activeElement?.dataset.ear === String(i); }, i);
    if (!landed) { await page.evaluate(i => document.querySelector(`[data-ear="${i}"]`)?.focus(), i); focus = []; }
    const before = await eye(page), was = await look(page, i);
    // Orca says nothing when its reading position is already on the control.
    if (!focus.length) { const at = spokenAt(box.text); if (at >= 0) focus.push(...read.slice(at, at + 4)); }
    tab[i] = focus.join(", ");
    const isField = /INPUT|SELECT|TEXTAREA/.test(box.tag) && !/button|submit|reset|image/.test(box.type ?? "");
    if (isField) {
      const choice = /radio|checkbox/.test(box.type);
      if (choice) { const peers = await page.evaluate(({ type }) => [...document.querySelectorAll(`input[type=${type}]`)].map(e => { const r = e.getBoundingClientRect(); return { y: r.y, x: r.x }; }), box); const first = peers.reduce((a, b) => b.y < a.y || b.y === a.y && b.x < a.x ? b : a);
        if (peers.length > 1 && first.y === box.y && first.x === box.x) { const q = before.filter(t => !t.control && t.b <= box.y + 6 && box.y - t.b < 60 && Math.abs(t.x - box.x) < 60).pop(); if (q && !says(focus, q.text)) add("1.3.1", "Question isn't read with its choices", q.text); } }
      else { const hint = before.filter(t => !t.control && t.size <= body * 1.05 && !t.bold && Math.abs(t.x - box.x) < 30 && (t.b <= box.y + 4 && box.y - t.b < 30 || t.y >= box.b - 4 && t.y - box.b < 14)).find(t => !says(focus, t.text) && t.text.length < 140); if (hint) add("1.3.1", "Hint next to the field isn't read", hint.text); }
      continue;
    }
    if (box.tag === "A" && box.href && !/^#?$|^javascript/.test(box.href)) continue;
    // Never send a form on someone else's website.
    if (test.path.startsWith("http") && await page.evaluate(i => { const e = document.querySelector(`[data-ear="${i}"]`); return !!e?.form && e.type === "submit"; }, i)) continue;
    const speech = await press(box.tag === "BUTTON" || box.tag === "A" || box.tag === "SUMMARY" || box.tag === "INPUT" ? "Enter" : "Space"); if (page.url().split("#")[0] !== url) { dirty = true; continue; }
    const after = await eye(page), now = await look(page, i), fresh = after.filter(t => !before.some(o => o.text === t.text));
    const moved = await page.evaluate(i => { const a = document.activeElement; return a && a !== document.body && a.dataset.ear !== String(i); }, i);
    if (!fresh.length && now === was) continue; dirty = true;
    if (!focus.length) continue;
    if (!role.test(focus.join(" ").replace(box.text, "")) || /^\s*link/i.test(focus[1] ?? "") && box.tag !== "A") { add("4.1.2", "Works like a control, not called one", box.text); continue; }
    const outside = fresh.filter(t => !box.text.includes(t.text) && !(t.x >= box.x - 1 && t.r <= box.r + 1 && t.y >= box.y - 1 && t.b <= box.b + 1));
    if (!outside.length) { if (!speech.length) add("4.1.2", "Changes on screen, nothing said", box.text); continue; }
    if (moved || speech.some(p => state.test(p)) || says(speech, outside.map(t => t.text).join(" "))) continue;
    if (await page.evaluate(() => { const f = [...document.querySelectorAll("input,select,textarea")].map(e => e.getBoundingClientRect()); return f.length > 0; }) && outside.some(t => /enter|must|required|valid|error|please|missing/i.test(t.text))) { add("3.3.1", "Error appears, isn't read", outside[0].text); continue; }
    await orca.press("Enter", { capture: false }); await sleep(250); const again = await eye(page);
    if (!again.some(t => t.text === outside[0].text)) add("4.1.2", "Opens and closes, not said", box.text); else add("4.1.3", "Message appears, isn't read", outside[0].text);
  } catch (error) {
    // The key press opened another page.
    if (!/context was destroyed|navigat/i.test(error.message)) throw error;
    await page.waitForLoadState().catch(() => {}); dirty = true;
  }
  return { ...test, read, tab, found };
}
const [shard, of] = process.env.SHARD.split("/").map(Number), all = JSON.parse(readFileSync("/out/tests.json")), results = [], began = Date.now();
for (const [i, test] of all.entries()) if (i % of === shard) { const t = Date.now(); try { let result; try { result = await check(test, process.env.INTERACT !== "0"); } catch (e) { if (!/No reply|nothing spoken/.test(e.message)) throw e; console.log("shard restart", test.id); await restart(); result = await check(test, true); } results.push({ ...result, ms: Date.now() - t }); } catch (e) { results.push({ ...test, error: String(e.message).split("\n")[0] }); } writeFileSync(`/out/${shard}.json`, JSON.stringify(results)); }
console.log(`shard ${shard}: ${results.length} in ${Date.now() - began}ms, restarts ${restarts}`);
await browser.close(); await orca.stop(); process.exit(0);
