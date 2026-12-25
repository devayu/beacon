import type { SpokenFinding } from "@beacon/core";
import type { Seen } from "./look";

export const words = (text: string) =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Most of the text was spoken, in any order. */
export function says(speech: string[], text: string) {
  const all = ` ${words(speech.join(" "))} `;
  const wanted = words(text).split(" ").filter(Boolean);
  return !wanted.length || wanted.filter((word) => all.includes(` ${word} `)).length / wanted.length > 0.6;
}

/** Spoken as written, even where Orca runs words together. */
export const saysExactly = (speech: string[], text: string) => {
  const joined = words(text).replaceAll(" ", "");
  return !!joined && words(speech.join(" ")).replaceAll(" ", "").includes(joined);
};

const covers = (a: Seen, b: Seen) => a.x < b.r && b.x < a.r && a.y < b.b && b.y < a.b;

/** Whether new text took the place of other text, as when a step or a tab changes. */
export const replaced = (fresh: Seen[], before: Seen[], after: Seen[]) =>
  before.some((old) => !after.some((block) => block.text === old.text) && fresh.some((block) => covers(old, block) && !block.text.includes(old.text)));

/** The part of a block that wasn't there before the press. */
export function addedText(text: string, before: string[]) {
  let shortest = text;
  for (const old of before) {
    let start = 0;
    while (start < old.length && old[start] === text[start]) start++;
    let end = 0;
    while (end < old.length - start && old.at(-1 - end) === text.at(-1 - end)) end++;
    // Only when all of the old text is still around the new part.
    if (start + end === old.length && text.length - old.length < shortest.length) shortest = text.slice(start, text.length - end);
  }
  return shortest.trim() || text;
}

const samePhrase = (phrase: string, text: string) => {
  const a = words(phrase);
  const b = words(text);
  return !!a && (a === b || a.startsWith(b) || (b.startsWith(a) && a.length > 3));
};

/** Where in the reading a piece of text was spoken, or -1. */
export function spokenAt(read: string[], text: string) {
  // The page title is said first, and isn't the text on the page.
  return read.findIndex((phrase, i) => !/^document web/.test(read[i + 1] ?? "") && samePhrase(phrase, text));
}

export function bodySize(flow: Seen[]) {
  const sizes = flow.filter((block) => !block.control).map((block) => block.size).sort((a, b) => a - b);
  return sizes[sizes.length >> 1] ?? 16;
}

const namedAsHeading = /^(heading \d|caption|term|legend|panel|group|.*\b(column|row) header)/i;

function headings(read: string[], flow: Seen[]): SpokenFinding[] {
  const body = bodySize(flow);
  const found: SpokenFinding[] = [];
  flow.forEach((block, i) => {
    const next = flow[i + 1];
    if (block.control || block.text.length > 80 || !next || next.y < block.b - 2) return;
    if (/[.,:;]$/.test(block.text) || !/\p{L}{2}/u.test(block.text)) return;
    if (!(block.bold || block.size >= body * 1.3) || !(next.size < block.size || !next.bold)) return;
    if (next.text.length < block.text.length || Math.abs(next.x - block.x) > 40) return;
    const at = spokenAt(read, block.text);
    if (at < 0) return;
    let end = at + 1;
    while (end < read.length && !flow.some((other) => other !== block && words(other.text).startsWith(words(read[end]!)))) end++;
    if (read.slice(Math.max(0, at - 1), end).some((phrase) => namedAsHeading.test(phrase))) return;
    found.push({ kind: "heading", seen: block.text, heard: read.slice(at, end) });
  });
  return found;
}

function order(read: string[], flow: Seen[]): SpokenFinding[] {
  const once = (block: Seen) =>
    read.filter((phrase) => samePhrase(phrase, block.text)).length === 1 &&
    flow.filter((other) => words(other.text) === words(block.text)).length === 1;
  // A field's label is read when its field is, wherever it stands.
  const placed = flow
    .filter((block) => !block.control)
    .map((block) => ({ ...block, at: spokenAt(read, block.text) }))
    .filter((block) => block.at >= 0 && words(block.text).length > 3 && once(block));
  const report = (blocks: typeof placed): SpokenFinding => ({
    kind: "order",
    seen: blocks.map((block) => block.text).join(" → "),
    heard: [...blocks].sort((a, b) => a.at - b.at).map((block) => block.text),
  });
  const found: SpokenFinding[] = [];
  // One above the other, read from the bottom up.
  stacked: for (const a of placed)
    for (const b of placed) {
      if (a.parent !== b.parent) continue;
      const shared = Math.min(a.r, b.r) - Math.max(a.x, b.x);
      if (a.b <= b.y + 1 && a.at > b.at && shared > 0.6 * Math.min(a.r - a.x, b.r - b.x) && Math.abs(a.x - b.x) < 8) {
        found.push(report([a, b]));
        break stacked;
      }
    }
  // Three or more side by side, read from right to left.
  const rows: (typeof placed)[] = [];
  for (const block of placed) {
    const row = rows.find(([first]) => first!.parent === block.parent && Math.abs(first!.y - block.y) < 4);
    if (row) row.push(block);
    else rows.push([block]);
  }
  for (const row of rows) {
    row.sort((a, b) => a.x - b.x);
    if (row.length < 3 || !row.every((block, i) => !i || block.at < row[i - 1]!.at)) continue;
    found.push(report(row));
    break;
  }
  return found;
}

function tablesAndLists(read: string[], flow: Seen[]): SpokenFinding[] {
  const found: SpokenFinding[] = [];
  const heard = (text: string) => {
    const at = spokenAt(read, text);
    return at < 0 ? [] : read.slice(at, at + 3);
  };
  // Without hearing it, there's no telling what it would have been called.
  const add = (kind: "table" | "list", seen: string, first: string) => {
    if (spokenAt(read, first) >= 0) found.push({ kind, seen, heard: heard(first) });
  };
  if (!read.some((phrase) => /^(table|grid|layout)\b|table with \d/i.test(phrase))) {
    const rows: Seen[][] = [];
    for (const block of flow) {
      const row = rows.find(([first]) => Math.abs(first!.y - block.y) < 4);
      if (row) row.push(block);
      else rows.push([block]);
    }
    const grid = rows.filter((row) => row.length >= 2).map((row) => row.sort((a, b) => a.x - b.x));
    const first = grid[0];
    if (
      first &&
      grid.length >= 3 &&
      grid.every(
        (row) =>
          row.length === first.length &&
          row.every((cell, i) => Math.abs(cell.x - first[i]!.x) < 6 && cell.text.length < 40 && !cell.control),
      )
    )
      add("table", first.map((cell) => cell.text).join(" | "), first[0]!.text);
  }
  if (!read.some((phrase) => /^list with|^•/i.test(phrase))) {
    const items = flow.flatMap((block) => block.lines).filter((line) => /^\s*([-•*–·‣◦]|\d+[.)])\s*\S/.test(line));
    if (items.length >= 3) add("list", items.slice(0, 3).join(" "), items[0]!);
  }
  return found;
}

/** What reading the page from top to bottom gives away. */
export function compareReading(read: string[], flow: Seen[]) {
  return [...headings(read, flow), ...order(read, flow), ...tablesAndLists(read, flow)];
}
