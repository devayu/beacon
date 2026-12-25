import type { Page } from "playwright";
import type { SpokenStop } from "@beacon/core";
import { words } from "./compare";

/** A line of text, a field or a picture: something a reader stops at. */
export type Place = {
  /** What it would be called, one or more ways. */
  texts: string[];
  control: boolean;
  image: boolean;
  /** On the page, or nothing when it can't be seen. */
  box: [x: number, y: number, w: number, h: number] | null;
  /** Its number among everything Tab reaches, for a field. */
  tab?: number;
  /** A field and its label are read as one. */
  goesWith?: number[];
};

const mostPlaces = 4000;

/** Everything a screen reader could stop at, in the order of the page. Taken
 * before reading starts, while the page looks like its capture. */
export const getPlaces = (page: Page, skip = "") =>
  page.evaluate(
    ({ skip, most }) => {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      const width = document.documentElement.clientWidth;
      const height = Math.max(document.documentElement.scrollHeight, document.body?.scrollHeight ?? 0);
      type Line = { texts: string[]; control: boolean; image: boolean; owner: Element | null; block: Element; label: Element | null; x: number; y: number; r: number; b: number };
      const lines: Line[] = [];
      const controls = "a[href],button,summary,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[role=switch]";
      const blockOf = (el: Element) => {
        while (el !== document.body && /^inline|^contents/.test(getComputedStyle(el).display)) el = el.parentElement!;
        return el;
      };
      const named = (el: Element) =>
        [el.getAttribute("aria-label"), el.getAttribute("alt"), el.getAttribute("title"), el.getAttribute("placeholder")]
          .concat([...((el as HTMLInputElement).labels ?? [])].map((label) => label.textContent))
          .concat(/^(submit|button|reset)$/.test((el as HTMLInputElement).type) ? (el as HTMLInputElement).value : null)
          .map((text) => text?.replace(/\s+/g, " ").trim() ?? "")
          .filter(Boolean);
      const add = (el: Element, control: boolean, image: boolean) => {
        if (getComputedStyle(el).visibility !== "visible") return;
        const rect = el.getBoundingClientRect();
        lines.push({ texts: named(el), control, image, owner: el, block: el, label: null, x: rect.x, y: rect.y, r: rect.right, b: rect.bottom });
      };
      const range = document.createRange();
      const visit = (node: Node, owner: Element | null) => {
        if (lines.length >= most) return;
        if (node instanceof Text) {
          if (!/[\p{L}\p{N}]/u.test(node.data) || getComputedStyle(node.parentElement!).visibility !== "visible") return;
          const block = blockOf(node.parentElement!);
          const label = node.parentElement!.closest("label");
          for (const word of node.data.matchAll(/\S+/g)) {
            range.setStart(node, word.index);
            range.setEnd(node, word.index + word[0].length);
            const rect = range.getBoundingClientRect();
            const last = lines.at(-1);
            if (last && last.owner === owner && last.block === block && !last.image && Math.abs(last.b - rect.bottom) < Math.max(4, rect.height / 2)) {
              last.texts[0] += " " + word[0];
              last.x = Math.min(last.x, rect.x);
              last.y = Math.min(last.y, rect.y);
              last.r = Math.max(last.r, rect.right);
              last.b = Math.max(last.b, rect.bottom);
            } else lines.push({ texts: [word[0]], control: !!owner, image: false, owner, block, label, x: rect.x, y: rect.y, r: rect.right, b: rect.bottom });
          }
          return;
        }
        if (!(node instanceof Element)) return;
        if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|IFRAME)$/.test(node.tagName) || node.getAttribute("aria-hidden") === "true") return;
        if (skip && node.matches(skip)) return;
        const style = getComputedStyle(node);
        // Also what is inside a closed fold, which still has a size.
        if (style.display !== "contents" && !node.checkVisibility()) return;
        if (/^(INPUT|SELECT|TEXTAREA)$/.test(node.tagName)) {
          if ((node as HTMLInputElement).type !== "hidden") add(node, true, false);
          return;
        }
        // An empty alt says the picture is there for looks, so nothing is read.
        if (node.tagName === "IMG" ? node.getAttribute("alt") !== "" : node.matches("svg[aria-label],[role=img]")) {
          add(node, !!owner, true);
          return;
        }
        if (node instanceof SVGElement) return;
        if (!node.matches(controls)) return node.childNodes.forEach((child) => visit(child, owner));
        const from = lines.length;
        node.childNodes.forEach((child) => visit(child, node));
        const inside = lines.slice(from);
        if (!inside.length) add(node, true, false);
        else if (inside[0]) {
          inside[0].texts.push(...named(node));
          // All of a button, not only the words on it.
          const rect = node.getBoundingClientRect();
          if (inside.length === 1 && rect.height < 90) Object.assign(inside[0], { x: rect.x, y: rect.y, r: rect.right, b: rect.bottom });
        }
      };
      visit(document.body, null);
      return {
        size: { w: width, h: height },
        lang: document.documentElement.lang.slice(0, 35),
        places: lines.map(({ texts, control, image, owner, label, x, y, r, b }): Place => {
          const seen = r - x >= 3 && b - y >= 3 && r > 0 && b > 0 && x < width && y < height;
          const field = owner && /^(INPUT|SELECT|TEXTAREA)$/.test(owner.tagName) ? (owner as HTMLInputElement) : null;
          const goesWith = lines.flatMap((other, i) =>
            (field && other.label && [...(field.labels ?? [])].includes(other.label as HTMLLabelElement)) ||
            (label && other.owner && (label as HTMLLabelElement).control === other.owner) ? [i] : []);
          return {
            texts, control, image,
            box: seen ? [Math.round(x), Math.round(y), Math.round(r - x), Math.round(b - y)] : null,
            ...(field?.dataset.beaconEar ? { tab: Number(field.dataset.beaconEar) } : {}),
            ...(goesWith.length ? { goesWith } : {}),
          };
        }),
      };
    },
    { skip, most: mostPlaces },
  );

/** What something is, rather than its text. */
const kindSaid =
  /^(heading \d|(visited |same page |image )?link|(toggle |menu )?button|image|entry|editable.*|combo box|check ?box|radio button|(not )?(checked|selected|pressed)|expanded|collapsed|list with .*|table with .*|leaving .*|clickable|read only.*)$/i;

const key = (text: string) => words(text).replaceAll(" ", "");

/** Places a phrase covers from this one on: part of a line, or several. */
function covers(said: string, index: number, keys: string[][]): number | null {
  for (const name of keys[index]!) {
    if (name === said || (said.length > 2 && name.includes(said))) return index;
    if (!said.startsWith(name)) continue;
    let last = index;
    let rest = said.slice(name.length);
    for (let next = index + 1; rest && next < keys.length; next++) {
      const more = keys[next]![0];
      if (!more || !(rest.startsWith(more) || more.startsWith(rest))) break;
      last = next;
      rest = rest.slice(more.length);
    }
    // A name that only begins the same way isn't the one that was read.
    if (!rest || (name.length > 1 && rest.length < said.length / 3)) return last;
  }
  return null;
}

type Match = { phrase: number; first: number; last: number };

/** The matches that fit together best when the page is read in order. Taking
 * the nearest one each time goes wrong for good after one bad jump. */
function align(said: string[], keys: string[][]): Match[] {
  type Step = Match & { score: number; before: Step | null };
  // For each place, the best way to have got there or earlier.
  const tree: (Step | null)[] = new Array(keys.length + 1).fill(null);
  const best = (place: number) => {
    let found: Step | null = null;
    for (let i = place + 1; i > 0; i -= i & -i) if (tree[i] && (!found || tree[i]!.score > found.score)) found = tree[i]!;
    return found;
  };
  said.forEach((text, phrase) => {
    if (!text) return;
    const steps: Step[] = [];
    for (let first = 0; first < keys.length; first++) {
      const last = covers(text, first, keys);
      if (last === null) continue;
      const before = best(first);
      const whole = keys[first]!.includes(text);
      // A new line is likelier than the same words again on this one.
      const moves = before?.last === first ? 0 : 1;
      steps.push({ phrase, first, last, before, score: (before?.score ?? 0) + Math.min(text.length, 40) + (whole ? 4 : 0) + moves });
    }
    for (const step of steps)
      for (let i = step.last + 1; i <= keys.length; i += i & -i) if (!tree[i] || step.score > tree[i]!.score) tree[i] = step;
  });
  const path: Match[] = [];
  for (let step = best(keys.length - 1); step; step = step.before) path.unshift(step);
  return path;
}

/** Orca passes over fields when it reads a whole page. People hear them with
 * Tab, so what was said then goes in where the field is. */
export function addFields(phrases: string[], places: Place[], tabbed: Map<number, string[]>) {
  const { covered, stops, reached } = follow(phrases, places, false);
  const added = places.flatMap((place, index) => {
    const heard = place.tab === undefined || reached.has(index) ? undefined : tabbed.get(place.tab);
    if (!heard?.length) return [];
    // Leaves out what was said about getting there.
    const names = place.texts.map(key);
    const own = heard.findIndex((phrase) => key(phrase) && names.some((name) => name.startsWith(key(phrase)) || key(phrase).startsWith(name)));
    const next = covered.findIndex((indexes) => indexes[0]! > index);
    return [{ at: next < 0 ? phrases.length : stops[next]!.from, heard: heard.slice(Math.max(0, own)) }];
  });
  const all = [...phrases];
  for (const { at, heard } of added.reverse()) all.splice(at, 0, ...heard);
  return all;
}

/** Ties what was said to where it is on the page. */
export function follow(phrases: string[], places: Place[], fieldsAdded = true) {
  const keys = places.map((place) => place.texts.map(key).filter(Boolean));
  const kinds = phrases.map((phrase) => kindSaid.test(phrase));
  const said = phrases.map((phrase, i) => (kinds[i] ? "" : key(phrase)));
  const matches = new Map(align(said, keys).map((match) => [match.phrase, match]));
  const reached = new Set([...matches.values()].flatMap(({ first, last }) => places.slice(first, last + 1).map((_, i) => first + i)));
  const stops: SpokenStop[] = [];
  /** Which places each stop covers. */
  const covered: number[][] = [];
  let at = -1;
  let kindHeard = false;

  const stop = (from: number, first: number, last: number) => {
    const own = places.slice(first, last + 1).map((_, i) => first + i);
    const indexes = [...new Set(own.flatMap((index) => [index, ...(places[index]!.goesWith ?? [])]))];
    if (covered.at(-1)?.join() === indexes.join()) return;
    const boxes = indexes.flatMap((index) => (places[index]!.box ? [places[index]!.box!] : []));
    const x = Math.min(...boxes.map((box) => box[0]));
    const y = Math.min(...boxes.map((box) => box[1]));
    const r = Math.max(...boxes.map((box) => box[0] + box[2]));
    const b = Math.max(...boxes.map((box) => box[1] + box[3]));
    stops.push({ from, ...(boxes.length ? { box: [x, y, r - x, b - y] } : {}) });
    covered.push(indexes);
    indexes.forEach((index) => reached.add(index));
  };

  phrases.forEach((phrase, i) => {
    const match = matches.get(i);
    if (match) {
      stop(i, match.first, match.last);
      at = match.last;
      kindHeard = false;
      return;
    }
    if (kinds[i] || /^unlabell?ed image/i.test(phrase)) {
      // “button” on its own is all there is to hear about one without a name.
      const next = places.findIndex((place, index) => index > at && !keys[index]!.length && (place.control || place.image) && !reached.has(index));
      const between = next > at && !places.slice(at + 1, next).some((_, k) => reached.has(at + 1 + k));
      if (between && (!places[at]?.control || kindHeard || /unlab/i.test(phrase))) {
        stop(i, next, next);
        at = next;
      }
      kindHeard = true;
      return;
    }
    // Read out of the page's order: go there, then carry on from here.
    const elsewhere = said[i]!.length < 4 ? -1 : keys.findIndex((names, index) => !reached.has(index) && names.includes(said[i]!));
    if (elsewhere >= 0) stop(i, elsewhere, elsewhere);
  });

  // A field nobody tabbed to wasn't silent. It just wasn't asked.
  places.forEach((place, index) => {
    if (!fieldsAdded || place.tab === undefined || reached.has(index) || !place.box) return;
    const near = covered.reduce((found, indexes, i) => (indexes[0]! < index ? i : found), -1);
    if (near < 0) return;
    const boxes = [index, ...(place.goesWith ?? [])].flatMap((i) => (places[i]!.box && !reached.has(i) ? [places[i]!.box!] : []));
    (stops[near]!.also ??= []).push(...boxes);
    [index, ...(place.goesWith ?? [])].forEach((i) => reached.add(i));
  });

  return {
    stops,
    covered,
    reached,
    /** The stop where a text was read. */
    stopOf(text: string) {
      const wanted = key(text);
      if (!wanted) return undefined;
      const reads = (test: (name: string) => boolean) =>
        covered.findIndex((indexes, i) => !!stops[i]!.box && indexes.some((index) => keys[index]!.some(test)));
      const exact = reads((name) => name === wanted);
      const found = exact >= 0 ? exact : reads((name) => name.length > 5 && (wanted.startsWith(name) || name.includes(wanted)));
      return found < 0 ? undefined : found;
    },
    /** Shown on the page, and never reached. For checking this file. */
    missed: places.filter((place, index) => place.box && !reached.has(index)),
  };
}
