/** Where what a screen reader says doesn't match what the page shows. */
export const spokenChecks = {
  heading: { criterion: "1.3.1", title: "Looks like a heading, isn’t announced as one", fix: "Use a heading element, h1 to h6, instead of styled text." },
  table: { criterion: "1.3.1", title: "Looks like a table, isn’t announced as one", fix: "Use table, tr, th and td so each cell is read with its headings." },
  list: { criterion: "1.3.1", title: "Looks like a list, isn’t announced as one", fix: "Use ul or ol with li instead of typed bullets or numbers." },
  question: { criterion: "1.3.1", title: "Question isn’t read with its choices", fix: "Put the choices in a fieldset and the question in its legend." },
  hint: { criterion: "1.3.1", title: "Hint isn’t read with its field", fix: "Give the hint an id and point the field’s aria-describedby at it." },
  order: { criterion: "1.3.2", title: "Read in a different order than shown", fix: "Put the content in the HTML in the order it appears on screen." },
  error: { criterion: "3.3.1", title: "Error appears but isn’t read", fix: "Move focus to the error, or show it in an element with role=\"alert\"." },
  control: { criterion: "4.1.2", title: "Works like a control, isn’t announced as one", fix: "Use a button or a link instead of a clickable div or span." },
  change: { criterion: "4.1.2", title: "Changes on screen, nothing is said", fix: "Say what changed: aria-pressed, aria-expanded or aria-current on the control, or a status message." },
  toggle: { criterion: "4.1.2", title: "Opens and closes, but doesn’t say so", fix: "Set aria-expanded on the control and update it each time." },
  message: { criterion: "4.1.3", title: "Message appears but isn’t read", fix: "Show it in an element with role=\"status\" that is already on the page." },
} as const;
export type SpokenKind = keyof typeof spokenChecks;
export const isSpokenKind = (value: unknown): value is SpokenKind =>
  typeof value === "string" && Object.hasOwn(spokenChecks, value);

export type SpokenFinding = {
  kind: SpokenKind;
  seen: string;
  heard: string[];
  /** The control that was pressed first. */
  pressed?: string;
  /** Where on the page it is, as an index into the stops. */
  stop?: number;
};
/** A place on the page, and the first phrase said there. */
export type SpokenStop = {
  from: number;
  /** x, y, width and height in the page's own pixels. Missing when it can be heard but not seen. */
  box?: SpokenBox;
  /** Fields nearby that the reader wasn't asked about, so nothing is known of them. */
  also?: SpokenBox[];
};
export type SpokenBox = [x: number, y: number, w: number, h: number];
export type SpokenPage = {
  reader: string;
  /** Everything said while reading from top to bottom, one phrase each. */
  phrases: string[];
  /** Where the reader went, in order. */
  stops: SpokenStop[];
  /** The page the stops were measured on. */
  size: { w: number; h: number };
  /** The language the page says it's in. */
  lang?: string;
  /** The page was longer than Beacon listens for. */
  cutShort: boolean;
  /** What was said on reaching each control with the Tab key. */
  controls: { name: string; heard: string[] }[];
  controlCount: number;
  /** Buttons were pressed too, not only reached. */
  pressed: boolean;
  findings: SpokenFinding[];
};
