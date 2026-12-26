import type { Page } from "playwright";

/** A block of text as a sighted person sees it. */
export type Seen = {
  text: string;
  x: number; y: number; r: number; b: number;
  size: number;
  bold: boolean;
  /** Part of a link, button or field. */
  control: boolean;
  /** Taken out of the page's flow, so its place says nothing about order. */
  fixed: boolean;
  /** Blocks with the same number share a parent. */
  parent: number;
  lines: string[];
};

export type Control = {
  x: number; y: number; r: number; b: number;
  tag: string;
  type: string;
  href: string | null;
  text: string;
  submits: boolean;
};

/** Visible text, one entry per block. */
export const look = (page: Page, skip = ""): Promise<Seen[]> =>
  page.evaluate((skip) => {
    type Part = Omit<Seen, "parent" | "lines">;
    const blocks = new Map<Element, Part & { lines: string[] }>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const isBlock = (el: Element) => el === document.body || !/^inline/.test(getComputedStyle(el).display);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const text = node.data.replace(/\s+/g, " ").trim();
      const el = node.parentElement!;
      if (!text || /^(SCRIPT|STYLE|NOSCRIPT|OPTION|TEXTAREA|TITLE)$/.test(el.tagName)) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      if (skip && el.closest(skip)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2 || rect.right < 0 || rect.bottom < 0) continue;
      let block: Element = el;
      while (!isBlock(block)) block = block.parentElement!;
      let fixed = false;
      for (let up: Element | null = el; up && !fixed; up = up.parentElement)
        fixed = /fixed|sticky|absolute/.test(getComputedStyle(up).position);
      const style = getComputedStyle(el);
      const part: Part = {
        text,
        x: rect.x, y: rect.y, r: rect.right, b: rect.bottom,
        size: parseFloat(style.fontSize),
        bold: Number(style.fontWeight) >= 600,
        control: !!el.closest("a,button,label,select,input,summary,[role=button],[role=link],[role=tab],[tabindex]"),
        fixed,
      };
      const known = blocks.get(block);
      if (!known) {
        blocks.set(block, { ...part, lines: [text] });
        continue;
      }
      known.text += " " + text;
      known.x = Math.min(known.x, part.x);
      known.y = Math.min(known.y, part.y);
      known.r = Math.max(known.r, part.r);
      known.b = Math.max(known.b, part.b);
      known.bold &&= part.bold;
      known.size = Math.min(known.size, part.size);
      known.control ||= part.control;
      if (node.previousSibling?.nodeName === "BR") known.lines.push(text);
    }
    const parents: (Element | null)[] = [];
    return [...blocks].map(([block, part]) => {
      let parent = parents.indexOf(block.parentElement);
      if (parent < 0) parent = parents.push(block.parentElement) - 1;
      return { ...part, parent };
    });
  }, skip);

/** Numbers everything Tab can reach, and returns how many there are. */
export const numberControls = (page: Page, skip = "") =>
  page.evaluate((skip) => {
    let count = 0;
    for (const el of document.querySelectorAll<HTMLElement>(
      "a[href],button,input:not([type=hidden]),select,textarea,summary,[tabindex]",
    )) {
      delete el.dataset.beaconEar;
      if (el.tabIndex < 0 || (el as HTMLButtonElement).disabled || !el.checkVisibility({ visibilityProperty: true })) continue;
      if (skip && el.closest(skip)) continue;
      el.dataset.beaconEar = String(count++);
    }
    return count;
  }, skip);

/** Brings a control into view and describes it. */
export const getControl = (page: Page, index: number): Promise<Control | null> =>
  page.evaluate((i) => {
    const el = document.querySelector<HTMLElement>(`[data-beacon-ear="${i}"]`);
    if (!el) return null;
    el.scrollIntoView({ block: "center" });
    const rect = el.getBoundingClientRect();
    const field = el as HTMLButtonElement;
    return {
      x: rect.x, y: rect.y, r: rect.right, b: rect.bottom,
      tag: el.tagName,
      type: field.type ?? "",
      href: el.getAttribute("href"),
      text: (el.innerText || el.getAttribute("aria-label") || el.id || "").replace(/\s+/g, " ").trim(),
      submits: /^(submit|image)$/.test(field.type) && !!field.form,
    };
  }, index);

/** How a control looks right now, to notice when a press changes it. */
export const appearance = (page: Page, index: number) =>
  page.evaluate((i) => {
    const el = document.querySelector(`[data-beacon-ear="${i}"]`);
    if (!el) return "";
    const s = getComputedStyle(el);
    return [s.backgroundColor, s.color, s.borderColor, s.backgroundImage, s.fontWeight, el.textContent].join("|");
  }, index);

/** Stands on the control before this one, so a real Tab press lands on it. */
export const standBefore = (page: Page, index: number) =>
  page.evaluate((i) => {
    let from = document.querySelector<HTMLElement>(`[data-beacon-ear="${i - 1}"]`);
    if (!from) {
      from = document.createElement("span");
      from.tabIndex = -1;
      from.dataset.beaconStart = "";
      document.body.prepend(from);
    }
    from.focus();
  }, index);

/** Whether Tab reached the control. If not, focus is put there. */
export const landedOn = (page: Page, index: number) =>
  page.evaluate((i) => {
    document.querySelector("[data-beacon-start]")?.remove();
    const active = document.activeElement as HTMLElement | null;
    if (active?.dataset.beaconEar === String(i)) return true;
    document.querySelector<HTMLElement>(`[data-beacon-ear="${i}"]`)?.focus();
    return false;
  }, index);

/** What a control tells assistive technology about its own state. */
export const exposedState = (page: Page, index: number) =>
  page.evaluate((i) => {
    const el = document.querySelector(`[data-beacon-ear="${i}"]`);
    const says = ["aria-pressed", "aria-checked", "aria-selected", "aria-expanded", "aria-current"];
    return says.map((name) => el?.getAttribute(name) ?? "").join("|") + (el?.closest("details")?.open ?? "");
  }, index);

export const focusMoved = (page: Page, index: number) =>
  page.evaluate((i) => {
    const active = document.activeElement as HTMLElement | null;
    return !!active && active !== document.body && active.dataset.beaconEar !== String(i);
  }, index);

/** Whether this is the top one of a group of choices. */
export const isFirstChoice = (page: Page, control: Control) =>
  page.evaluate(({ type, x, y }) => {
    const peers = [...document.querySelectorAll(`input[type=${type}]`)].map((el) => el.getBoundingClientRect());
    return peers.length > 1 && !peers.some((peer) => peer.y < y || (peer.y === y && peer.x < x));
  }, control);

export const hasFields = (page: Page) =>
  page.evaluate(() => !!document.querySelector("input,select,textarea"));
