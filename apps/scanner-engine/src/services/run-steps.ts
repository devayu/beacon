import type { Locator, Page } from "playwright";
import {
  describeStep,
  fillTemplate,
  hostAllowed,
  looksRisky,
  type Step,
} from "@beacon/core";

const wait = 10_000;

const prefixed = /^(label|placeholder|testid|text|role)=([\s\S]+)$/;

const tags = new Set(
  `a abbr address area article aside audio b base bdi bdo blockquote body br
  button canvas caption cite code col colgroup data datalist dd del details dfn
  dialog div dl dt em embed fieldset figcaption figure footer form h1 h2 h3 h4
  h5 h6 head header hgroup hr html i iframe img input ins kbd label legend li
  link main map mark math menu meta meter nav noscript object ol optgroup option
  output p picture pre progress q rp rt ruby s samp script search section select
  slot small source span strong style sub summary sup svg table tbody td template
  textarea tfoot th thead time title tr track u ul var video wbr
  circle defs ellipse g image line path polygon polyline rect symbol text tspan
  use`.split(/\s+/),
);

/** “featured work” parses as CSS, but no page has those tags. Real tag names
 * and custom elements stay selectors, and so does anything with CSS syntax. */
export function plainWords(target: string) {
  const words = target.trim().split(/\s+/);
  return (
    words.every((word) =>
      /^(&|[\p{L}\p{N}]+(['’-][\p{L}\p{N}]+)*[,.!?…]?)$/u.test(word),
    ) &&
    !words.every((word) => {
      const name = word.replace(/,$/, "");
      return tags.has(name.toLowerCase()) || /^[a-z][a-z\d]*-[a-z\d-]+$/.test(name);
    })
  );
}

/** label=, placeholder=, testid=, text= and role= read like a person would say
 * them. Plain words match what the page shows, or a field's label. Anything
 * else is a CSS selector. */
export function locate(
  page: Page,
  target: string,
  words: "text" | "label" = "text",
): Locator {
  const [, kind, rest] =
    prefixed.exec(target) ??
    (plainWords(target) ? [target, words, target.trim()] : []);
  if (!kind || !rest) return page.locator("css=" + target).first();
  if (kind === "label") return page.getByLabel(rest).first();
  if (kind === "placeholder") return page.getByPlaceholder(rest).first();
  if (kind === "testid") return page.getByTestId(rest).first();
  if (kind === "text") return page.getByText(rest).first();
  const [, role, name] = /^([a-z]+)(?:\[name="([\s\S]*)"\])?$/.exec(rest) ?? [];
  if (!role) throw new Error(`“${target}” isn’t a valid element`);
  return page
    .getByRole(
      role as Parameters<Page["getByRole"]>[0],
      name ? { name } : undefined,
    )
    .first();
}

export type StepContext = {
  baseUrl: string;
  approved: string[];
  variables: Record<string, string>;
  /** Called with the element right before it's clicked. */
  beforeClick?: (element: Locator) => Promise<void>;
};

/** Runs one step. Errors name the step and never repeat what was typed. */
export async function runStep(
  page: Page,
  step: Step,
  context: StepContext,
): Promise<"ok" | "skipped"> {
  if (
    step.onlyIf &&
    !(await locate(page, step.onlyIf)
      .isVisible()
      .catch(() => false))
  )
    return "skipped";
  try {
    await perform(page, step, context);
    return "ok";
  } catch (error) {
    if (step.optional) return "skipped";
    const name = describeStep(step);
    if (error instanceof StepError)
      throw new Error(`${name}. ${error.message}`);
    const target = "target" in step ? step.target : "";
    // An element that is there but can't be used needs no other selector.
    const hint =
      target &&
      !prefixed.test(target) &&
      !(await locate(page, target, wordsFor(step)).count().catch(() => 0))
        ? wordsFor(step) === "label"
          ? " To find a field by its label, use label=, like label=Email."
          : " To find an element by its words, use text=, like text=Add to cart."
        : "";
    throw new Error(
      target
        ? `${name}. Beacon couldn’t find or use ${target} within ${wait / 1000} seconds.${hint}`
        : `${name}. The page didn’t respond in time.`,
    );
  }
}

class StepError extends Error {}

/** The element a step works on, if it has one. */
export const stepElement = (page: Page, step: Step) =>
  "target" in step ? locate(page, step.target, wordsFor(step)) : undefined;

const wordsFor = (step: Step) =>
  ["fill", "select", "check"].includes(step.action) ? "label" : "text";

async function perform(
  page: Page,
  step: Step,
  { baseUrl, approved, variables, beforeClick }: StepContext,
) {
  const fill = (value: string) => {
    try {
      return fillTemplate(value, variables);
    } catch (error) {
      throw new StepError((error as Error).message + ".");
    }
  };
  if (step.action === "goto") {
    const url = new URL(fill(step.value), baseUrl);
    if (!hostAllowed(url.host, approved))
      throw new StepError(`${url.host} isn’t an approved domain.`);
    const response = await page.goto(url.href, {
      waitUntil: "domcontentloaded",
      timeout: 30_000,
    });
    if ((response?.status() ?? 200) >= 400)
      throw new StepError(
        `The page returned an error (${response!.status()}).`,
      );
    return;
  }
  if (step.action === "press") {
    await page.keyboard.press(step.value.replace(/\s*\+\s*/g, "+"));
    return settle(page);
  }
  if (step.action === "waitForUrl") {
    const part = fill(step.value);
    return page.waitForURL((url) => url.href.includes(part), {
      timeout: 15_000,
    });
  }
  if (step.action === "scan") return;
  const element = locate(page, step.target, wordsFor(step));
  if (step.action === "waitFor") return element.waitFor({ timeout: 15_000 });
  if (step.action === "fill")
    return element.fill(fill(step.value), { timeout: wait });
  if (step.action === "check") return element.check({ timeout: wait });
  if (step.action === "hover") return element.hover({ timeout: wait });
  if (step.action === "select") {
    const value = fill(step.value);
    await element.waitFor({ timeout: wait });
    const chosen = await element
      .selectOption({ label: value }, { timeout: 1500 })
      .catch(() => []);
    if (!chosen.length) await element.selectOption(value, { timeout: 1500 });
    return;
  }
  await element.waitFor({ timeout: wait });
  if (!step.allow) {
    const name = await element.evaluate((el) =>
      [
        el.getAttribute("aria-label"),
        el.textContent,
        (el as HTMLInputElement).value,
        el.getAttribute("title"),
      ]
        .filter(Boolean)
        .join(" ")
        .slice(0, 200),
    );
    if (looksRisky(name))
      throw new StepError(
        "This could change real data, so it needs “Allow this click” turned on.",
      );
  }
  await beforeClick?.(element);
  // Sites that change pages in place can take a while to get there, and the
  // next step must not run on the page this one left.
  const from = page.url();
  const leaves = await element
    .evaluate((el) => {
      const link = el.closest("a");
      if (!link?.href || (link.target && link.target !== "_self")) return false;
      const to = new URL(link.href);
      return (
        /^https?:$/.test(to.protocol) &&
        to.origin + to.pathname + to.search !==
          location.origin + location.pathname + location.search
      );
    })
    .catch(() => false);
  await element.click({ timeout: wait });
  if (leaves)
    await page
      .waitForURL((url) => url.href !== from, {
        timeout: 5000,
        waitUntil: "commit",
      })
      .catch(() => undefined);
  await settle(page);
}

/** A click may start a navigation a moment later. */
async function settle(page: Page) {
  await page.waitForTimeout(150);
  await page
    .waitForLoadState("domcontentloaded", { timeout: 15_000 })
    .catch(() => undefined);
}
