export type Level = "A" | "AA" | "AAA";
export type Criterion = { id: string; name: string; level: Level; since: "2.0" | "2.1" | "2.2" };

// Success criteria in WCAG 2.2. 4.1.1 Parsing was removed in 2.2.
const list = `
1.1.1|Non-text Content|A
1.2.1|Audio-only and Video-only (Prerecorded)|A
1.2.2|Captions (Prerecorded)|A
1.2.3|Audio Description or Media Alternative (Prerecorded)|A
1.2.4|Captions (Live)|AA
1.2.5|Audio Description (Prerecorded)|AA
1.2.6|Sign Language (Prerecorded)|AAA
1.2.7|Extended Audio Description (Prerecorded)|AAA
1.2.8|Media Alternative (Prerecorded)|AAA
1.2.9|Audio-only (Live)|AAA
1.3.1|Info and Relationships|A
1.3.2|Meaningful Sequence|A
1.3.3|Sensory Characteristics|A
1.3.4|Orientation|AA|2.1
1.3.5|Identify Input Purpose|AA|2.1
1.3.6|Identify Purpose|AAA|2.1
1.4.1|Use of Color|A
1.4.2|Audio Control|A
1.4.3|Contrast (Minimum)|AA
1.4.4|Resize Text|AA
1.4.5|Images of Text|AA
1.4.6|Contrast (Enhanced)|AAA
1.4.7|Low or No Background Audio|AAA
1.4.8|Visual Presentation|AAA
1.4.9|Images of Text (No Exception)|AAA
1.4.10|Reflow|AA|2.1
1.4.11|Non-text Contrast|AA|2.1
1.4.12|Text Spacing|AA|2.1
1.4.13|Content on Hover or Focus|AA|2.1
2.1.1|Keyboard|A
2.1.2|No Keyboard Trap|A
2.1.3|Keyboard (No Exception)|AAA
2.1.4|Character Key Shortcuts|A|2.1
2.2.1|Timing Adjustable|A
2.2.2|Pause, Stop, Hide|A
2.2.3|No Timing|AAA
2.2.4|Interruptions|AAA
2.2.5|Re-authenticating|AAA
2.2.6|Timeouts|AAA|2.1
2.3.1|Three Flashes or Below Threshold|A
2.3.2|Three Flashes|AAA
2.3.3|Animation from Interactions|AAA|2.1
2.4.1|Bypass Blocks|A
2.4.2|Page Titled|A
2.4.3|Focus Order|A
2.4.4|Link Purpose (In Context)|A
2.4.5|Multiple Ways|AA
2.4.6|Headings and Labels|AA
2.4.7|Focus Visible|AA
2.4.8|Location|AAA
2.4.9|Link Purpose (Link Only)|AAA
2.4.10|Section Headings|AAA
2.4.11|Focus Not Obscured (Minimum)|AA|2.2
2.4.12|Focus Not Obscured (Enhanced)|AAA|2.2
2.4.13|Focus Appearance|AAA|2.2
2.5.1|Pointer Gestures|A|2.1
2.5.2|Pointer Cancellation|A|2.1
2.5.3|Label in Name|A|2.1
2.5.4|Motion Actuation|A|2.1
2.5.5|Target Size (Enhanced)|AAA|2.1
2.5.6|Concurrent Input Mechanisms|AAA|2.1
2.5.7|Dragging Movements|AA|2.2
2.5.8|Target Size (Minimum)|AA|2.2
3.1.1|Language of Page|A
3.1.2|Language of Parts|AA
3.1.3|Unusual Words|AAA
3.1.4|Abbreviations|AAA
3.1.5|Reading Level|AAA
3.1.6|Pronunciation|AAA
3.2.1|On Focus|A
3.2.2|On Input|A
3.2.3|Consistent Navigation|AA
3.2.4|Consistent Identification|AA
3.2.5|Change on Request|AAA
3.2.6|Consistent Help|A|2.2
3.3.1|Error Identification|A
3.3.2|Labels or Instructions|A
3.3.3|Error Suggestion|AA
3.3.4|Error Prevention (Legal, Financial, Data)|AA
3.3.5|Help|AAA
3.3.6|Error Prevention (All)|AAA
3.3.7|Redundant Entry|A|2.2
3.3.8|Accessible Authentication (Minimum)|AA|2.2
3.3.9|Accessible Authentication (Enhanced)|AAA|2.2
4.1.2|Name, Role, Value|A
4.1.3|Status Messages|AA|2.1`;

export const criteria: Criterion[] = list
  .trim()
  .split("\n")
  .map((line) => {
    const [id, name, level, since] = line.split("|");
    return { id: id!, name: name!, level: level as Level, since: (since ?? "2.0") as Criterion["since"] };
  });
const byId = new Map(criteria.map((c) => [c.id, c]));
export const criterion = (id: string) => byId.get(id);

/** axe tags criteria as wcag143 or wcag1410: principle, guideline, then the rest. */
export function criteriaFromTags(tags: readonly string[] = []) {
  return tags.flatMap((tag) => {
    const match = /^wcag(\d)(\d)(\d+)$/.exec(tag);
    return match ? [`${match[1]}.${match[2]}.${match[3]}`] : [];
  });
}

export const standards = {
  "wcag20-a": { name: "WCAG 2.0 A", tags: ["wcag2a"] },
  "wcag20-aa": { name: "WCAG 2.0 AA", tags: ["wcag2a", "wcag2aa"] },
  "wcag21-aa": { name: "WCAG 2.1 AA", tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
  "wcag22-aa": { name: "WCAG 2.2 AA", tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] },
  "wcag22-aaa": {
    name: "WCAG 2.2 AAA",
    tags: ["wcag2a", "wcag2aa", "wcag2aaa", "wcag21a", "wcag21aa", "wcag22aa"],
  },
} as const;
export type Standard = keyof typeof standards;
export const defaultStandard: Standard = "wcag22-aa";
export function isStandard(value: unknown): value is Standard {
  return typeof value === "string" && Object.hasOwn(standards, value);
}

/** Criteria a standard asks for, for manual checks and coverage. */
export function criteriaFor(standard: Standard) {
  const levels: Level[] = standard.endsWith("aaa") ? ["A", "AA", "AAA"] : standard.endsWith("aa") ? ["A", "AA"] : ["A"];
  const version = standard.startsWith("wcag20") ? 0 : standard.startsWith("wcag21") ? 1 : 2;
  return criteria.filter((c) => levels.includes(c.level) && Number(c.since.slice(2)) <= version);
}

export const categories = {
  contrast: "Contrast",
  names: "Names and labels",
  images: "Images",
  forms: "Forms",
  aria: "ARIA",
  structure: "Structure",
  keyboard: "Keyboard",
  language: "Language",
  tables: "Tables",
  media: "Media",
  other: "Other",
} as const;
export type Category = keyof typeof categories;
const axeCategory: Record<string, Category> = {
  "cat.color": "contrast",
  "cat.name-role-value": "names",
  "cat.text-alternatives": "images",
  "cat.forms": "forms",
  "cat.aria": "aria",
  "cat.semantics": "structure",
  "cat.structure": "structure",
  "cat.parsing": "structure",
  "cat.keyboard": "keyboard",
  "cat.language": "language",
  "cat.tables": "tables",
  "cat.time-and-media": "media",
};
export function categoryFromTags(tags: readonly string[] = []): Category {
  for (const tag of tags) if (axeCategory[tag]) return axeCategory[tag]!;
  return "other";
}
