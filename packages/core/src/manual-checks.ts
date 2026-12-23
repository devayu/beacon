import { criteriaFor, type Standard } from "./wcag";

export type ManualCheck = { key: string; group: "Keyboard" | "Screen reader" | "WCAG"; title: string; detail: string };

const keyboard: [string, string, string][] = [
  ["reach", "Every control can be reached", "Use Tab and Shift+Tab through the page. Nothing that works with a mouse is skipped."],
  ["order", "Focus moves in a sensible order", "The order matches how the page reads."],
  ["visible", "Focus is always visible", "You can see where you are at every stop, and nothing covers it."],
  ["operate", "Controls work with the keyboard", "Enter and Space activate buttons and links. Arrow keys work in menus, tabs and sliders."],
  ["trap", "Focus is never trapped", "You can leave every widget, embed and dialog."],
  ["dialog", "Dialogs manage focus", "Focus moves in, stays in, and returns to the opener. Escape closes it."],
  ["skip", "Repeated content can be skipped", "A skip link or landmarks get past the navigation."],
];
const reader: [string, string, string][] = [
  ["title", "The page title says where you are", "It is read first and is different on every page."],
  ["landmarks", "Headings and landmarks describe the page", "Moving by heading gives a usable outline."],
  ["names", "Controls say what they do", "Each has a name, a role and its state."],
  ["images", "Images are described or hidden", "Meaningful images have a useful description. Decorative ones are silent."],
  ["forms", "Fields announce labels, hints and errors", "An error is announced when it appears and is tied to its field."],
  ["updates", "Changes are announced", "Loading, results and confirmations are spoken without moving focus."],
  ["tables", "Tables read with their headers", "Moving between cells announces the row and column."],
];

/** What automated rules can't settle: hands-on checks, then each criterion. */
export function manualChecks(standard: Standard): ManualCheck[] {
  return [
    ...keyboard.map(([key, title, detail]) => ({ key: "keyboard." + key, group: "Keyboard" as const, title, detail })),
    ...reader.map(([key, title, detail]) => ({ key: "reader." + key, group: "Screen reader" as const, title, detail })),
    ...criteriaFor(standard).map((c) => ({
      key: "wcag." + c.id, group: "WCAG" as const, title: `${c.id} ${c.name}`, detail: `Level ${c.level}`,
    })),
  ];
}
