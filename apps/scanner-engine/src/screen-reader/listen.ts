import type { BrowserContext, Page } from "playwright";
import { looksRisky, type SpokenFinding, type SpokenKind, type SpokenPage } from "@beacon/core";
import { changesPage } from "../utils/browser";
import { redactText } from "../utils/redact";
import { addedText, bodySize, compareReading, replaced, says, saysExactly, spokenAt, words } from "./compare";
import { addFields, follow, getPlaces } from "./follow";
import {
  appearance, exposedState, focusMoved, getControl, hasFields, isFirstChoice, landedOn, look, numberControls, standBefore, type Control,
} from "./look";
import { sleep, type ScreenReader } from "./orca";

export const mostControls = 25;
const controlsBudget = 75_000;
const keptPhrases = 1500;

// Said after the name of anything that can be used.
const role =
  /\b(button|link|check ?box|radio|entry|text|password|combo box|list ?box|menu|tab|slider|switch|spin|toggle|heading|image|tree|editable|option|date|video|audio|opens|table|dialog|frame|scroll)\b/i;
const stateSaid = /\b(expanded|collapsed|pressed|not pressed|checked|not checked|selected|not selected|on|off|opens|invalid)\b/i;
const complaint = /enter|must|required|valid|error|please|missing/i;
// Pressing these would end the session the page was opened with.
const leaves = /\b(log|sign) ?(out|off)\b/i;

const siteOf = (url: string) => new URL(url).hostname.split(".").slice(-2).join(".");

/** Nothing Beacon does after a page has loaded may change the site or leave it. */
async function guard(context: BrowserContext, page: Page) {
  const watch = { loaded: false, interrupted: false, submitting: false, sockets: 0 };
  await context.route("**/*", (route) => {
    const request = route.request();
    if (!watch.loaded) return route.fallback();
    const leaving = changesPage(request);
    const answer = /^(fetch|xhr)$/.test(request.resourceType()) && siteOf(request.url()) === siteOf(page.url());
    const reads = /^(GET|HEAD|OPTIONS)$/.test(request.method()) && !(watch.submitting && answer);
    if (!leaving && reads) return route.fallback();
    // Without its answer from the site, a control can't be judged. Analytics don't count.
    if (leaving || answer) watch.interrupted = true;
    return route.abort("blockedbyclient");
  });
  context.on("page", (popup) => {
    if (popup === page) return;
    watch.interrupted = true;
    void popup.close().catch(() => undefined);
  });
  // What goes over a live connection can't be held back.
  page.on("websocket", () => void watch.sockets++);
  page.on("dialog", (dialog) => void dialog.dismiss().catch(() => undefined));
  return watch;
}

/** Selectors come from settings, so one that doesn't parse is ignored. */
const usable = (page: Page, selectors: string[]) =>
  page.evaluate(
    (all) =>
      all
        .filter((selector) => {
          try {
            document.querySelector(selector);
            return true;
          } catch {
            return false;
          }
        })
        .join(","),
    selectors,
  );

/** Typed values are read out too, and they're someone's details. */
const emptyFields = (page: Page) =>
  page.evaluate(() => {
    for (const field of document.querySelectorAll<HTMLInputElement>("input, textarea"))
      if (!/^(button|submit|reset|image|checkbox|radio|hidden)$/.test(field.type)) field.value = "";
  });

/** Masked content is neither read nor kept. */
const hide = (page: Page, mask: string) =>
  page.evaluate((selector) => {
    // Unlike a style element, this isn't stopped by the page's own CSP.
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`:is(${selector}) { visibility: hidden !important; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }, mask);

export type ListenOptions = {
  /** Loads the page, or fails if it can't be reached. */
  open: () => Promise<void>;
  /** Press buttons as well, to hear what they say afterwards. */
  press: boolean;
  exclude?: string[];
  mask?: string[];
  /** The page isn't public, so personal details are taken out of what is kept. */
  personal?: boolean;
};

/** Reads a page with a real screen reader and compares that with what it shows. */
export async function listenTo(
  reader: ScreenReader,
  context: BrowserContext,
  page: Page,
  options: ListenOptions,
): Promise<SpokenPage> {
  const watch = await guard(context, page);
  await warmUp(reader, page);
  await reader.forget();

  const open = async () => {
    watch.loaded = false;
    watch.submitting = false;
    watch.sockets = 0;
    await options.open();
    if (options.mask?.length) {
      const mask = await usable(page, options.mask);
      if (mask) await hide(page, mask);
    }
    if (options.personal) await emptyFields(page);
    await page.bringToFront();
    await sleep(700);
    watch.loaded = true;
  };

  await open();
  const skip = options.exclude?.length ? await usable(page, options.exclude) : "";
  await numberControls(page, skip);
  const { places, size, lang } = await getPlaces(page, skip);
  let { phrases: read, cutShort } = await reader.readAll();
  const seen = await look(page, skip);
  if (!read.length && seen.length) throw new Error("No reply from the screen reader");
  const flow = seen.filter((block) => !block.fixed);
  // Reaching the end means hearing most of what is shown last.
  const last = flow.filter((block) => words(block.text)).slice(-3);
  const heardEnd = () => last.filter((block) => says(read, block.text)).length >= last.length / 2;
  if (!cutShort && !heardEnd()) {
    const again = await reader.readAll();
    if (again.phrases.length > read.length) read = again.phrases;
    cutShort = again.cutShort || !heardEnd();
  }
  const findings: SpokenFinding[] = compareReading(read, flow);
  const add = (kind: SpokenKind, text: string, heard: string[], pressed?: string) =>
    findings.push({ kind, seen: text, heard, pressed });

  const url = page.url().split("#")[0];
  const body = bodySize(flow);
  const controlCount = await numberControls(page, skip);
  const controls: SpokenPage["controls"] = [];
  const tabbed = new Map<number, string[]>();
  const deadline = Date.now() + controlsBudget;
  let dirty = false;

  for (let i = 0; i < Math.min(controlCount, mostControls) && Date.now() < deadline; i++) {
    if (dirty) {
      await open();
      await numberControls(page, skip);
      dirty = false;
    }
    const control = await getControl(page, i);
    if (!control) continue;
    const earlier = await look(page, skip);
    let heard: string[] = [];
    // Once in a while Orca misses a key press, so silence gets a second try.
    for (let attempt = 0; attempt < 2 && !heard.length; attempt++) {
      await standBefore(page, i);
      await sleep(120);
      heard = await reader.press("Tab");
      if (!(await landedOn(page, i))) heard = [];
    }
    const before = await look(page, skip);
    // Orca says nothing when its reading position is already on the control.
    if (!heard.length) {
      const at = spokenAt(read, control.text);
      if (at >= 0) heard = read.slice(at, at + 4);
    }
    controls.push({ name: control.text, heard });
    tabbed.set(i, heard);

    if (/^(INPUT|SELECT|TEXTAREA)$/.test(control.tag) && !/^(button|submit|reset|image)$/.test(control.type)) {
      // Hearing nothing at all says more about the listening than about the field.
      const missing = heard.length ? await missingFromField(page, control, before, body, heard) : null;
      if (missing) add(missing.kind, missing.text, heard);
      continue;
    }
    if (!options.press || !mayPress(control) || (control.submits && watch.sockets)) continue;

    // Text that comes and goes by itself can't be blamed on a press.
    const texts = new Set(before.map((block) => block.text));
    if (earlier.length !== before.length || earlier.some((block) => !texts.has(block.text))) continue;

    const was = await appearance(page, i);
    const state = await exposedState(page, i);
    watch.interrupted = false;
    // An empty form shows its errors on the page. Nothing in it reaches the site.
    watch.submitting = control.submits;
    const native = /^(BUTTON|A|SUMMARY|INPUT)$/.test(control.tag);
    const speech = await reader.press(native ? "Enter" : "Space");
    if (watch.interrupted || page.url().split("#")[0] !== url) {
      dirty = true;
      continue;
    }
    const after = await look(page, skip);
    const fresh = after.filter((block) => !before.some((known) => known.text === block.text));
    if (!fresh.length && (await appearance(page, i)) === was && !control.submits) continue;
    dirty = true;
    if (!fresh.length && control.submits) continue;
    if (!heard.length) continue;

    const saidAs = heard.join(" ").replace(control.text, "");
    if (!role.test(saidAs) || (/^\s*link/i.test(heard[1] ?? "") && control.tag !== "A")) {
      add("control", control.text, heard);
      continue;
    }
    if ((await exposedState(page, i)) !== state) continue;
    const name = (await getControl(page, i))?.text ?? "";
    if (name !== control.text && saysExactly(speech, name)) continue;
    const inside = (block: (typeof fresh)[number]) =>
      control.text.includes(block.text) ||
      (block.x >= control.x - 1 && block.r <= control.r + 1 && block.y >= control.y - 1 && block.b <= control.b + 1);
    const outside = fresh.filter((block) => !inside(block));
    const first = outside[0];
    if (!first) {
      if (!speech.length) add("change", control.text, []);
      continue;
    }
    if (
      (await focusMoved(page, i)) ||
      speech.some((phrase) => stateSaid.test(phrase)) ||
      says(speech, outside.map((block) => block.text).join(" "))
    )
      continue;
    const added = (block: (typeof fresh)[number]) => addedText(block.text, before.map((known) => known.text));
    const problem = outside.find((block) => complaint.test(added(block)));
    if (problem && (await hasFields(page))) {
      add("error", added(problem), speech, control.text);
      continue;
    }
    if (replaced(outside, before, after)) {
      if (!speech.length) add("change", control.text, []);
      continue;
    }
    // Pressing again tells a menu from a message.
    await reader.press("Enter");
    const again = await look(page, skip);
    if (again.some((block) => block.text === first.text)) add("message", added(first), speech, control.text);
    else add("toggle", control.text, speech);
  }

  const all = addFields(read, places, tabbed);
  const path = follow(all.slice(0, keptPhrases), places);
  const clean = (text: string, most: number) => (options.personal ? redactText(text) : text).slice(0, most);
  return {
    reader: reader.name,
    phrases: all.slice(0, keptPhrases).map((phrase) => clean(phrase, 400)),
    stops: path.stops,
    size,
    ...(lang ? { lang } : {}),
    cutShort: cutShort || all.length > keptPhrases,
    controls: controls.map(({ name, heard }) => ({ name: clean(name, 120), heard: heard.map((phrase) => clean(phrase, 200)) })),
    controlCount,
    pressed: options.press,
    findings: findings.map(({ kind, seen, heard, pressed }) => ({
      kind,
      seen: clean(seen, 200),
      ...(pressed ? { pressed: clean(pressed, 120) } : {}),
      heard: heard.slice(0, 6).map((phrase) => clean(phrase, 200)),
      // Something that only showed up after a press is found by its button.
      stop: path.stopOf(pressed ?? (kind === "order" ? seen.split(" → ")[0]! : seen)),
    })),
  };
}

/** A new window isn't read until Orca has noticed it. */
async function warmUp(reader: ScreenReader, page: Page) {
  for (let i = 0; i < 10; i++) {
    await page.goto("data:text/html,<title>Beacon</title><h1>Warm up</h1><p>Ready</p>");
    await page.bringToFront();
    const { phrases } = await reader.readAll(1);
    if (phrases.some((phrase) => /Ready/.test(phrase))) return;
  }
  throw new Error("No reply from the screen reader");
}

const mayPress = (control: Control) =>
  !(control.tag === "A" && control.href && !/^#?$|^javascript/.test(control.href)) &&
  // “What is your refund policy?” opens an answer. “Refund order” doesn't.
  (!looksRisky(control.text) || control.text.endsWith("?")) &&
  !leaves.test(control.text);

/** Text beside a field that a sighted person uses and a listener doesn't get. */
async function missingFromField(
  page: Page,
  control: Control,
  before: Awaited<ReturnType<typeof look>>,
  body: number,
  heard: string[],
): Promise<{ kind: SpokenKind; text: string } | null> {
  if (/^(radio|checkbox)$/.test(control.type)) {
    if (!(await isFirstChoice(page, control))) return null;
    const question = before
      .filter((block) => !block.control && block.b <= control.y + 6 && control.y - block.b < 60 && Math.abs(block.x - control.x) < 60)
      .pop();
    return question && !says(heard, question.text) ? { kind: "question", text: question.text } : null;
  }
  const hint = before.find((block) => {
    if (block.control || block.bold || block.size > body * 1.05 || Math.abs(block.x - control.x) >= 30) return false;
    const above = block.b <= control.y + 4 && control.y - block.b < 30;
    const below = block.y >= control.b - 4 && block.y - control.b < 14;
    return (above || below) && block.text.length < 140 && !says(heard, block.text);
  });
  return hint ? { kind: "hint", text: hint.text } : null;
}
