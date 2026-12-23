import { maxSteps, type Step } from "./steps";

export type Imported = { steps: Step[]; skipped: string[] };

type Draft = { action: Step["action"]; target?: string; value?: string };

function finish(drafts: Draft[], skipped: string[]): Imported {
  const steps = drafts.slice(0, maxSteps).map((draft, i) => {
    // A recording holds whatever was typed. Never save a password from one.
    const secret = draft.action === "fill" && /pass(word|code)?|secret|otp/i.test(draft.target ?? "");
    return {
      id: `s${i + 1}`,
      label: "",
      ...draft,
      ...(secret ? { value: "{{password}}" } : {}),
    } as Step;
  });
  // A recording has no checkpoints. Scan the page it ends on.
  if (steps.length && !steps.some((step) => step.action === "scan"))
    steps.push({ id: `s${steps.length + 1}`, label: "Final state", action: "scan" });
  return { steps, skipped };
}

function recorderTarget(selectors: unknown): string | undefined {
  if (!Array.isArray(selectors)) return;
  const options = selectors
    .map((option) => (Array.isArray(option) ? option.at(-1) : option))
    .filter((option): option is string => typeof option === "string");
  const css = options.find((option) => !/^(aria|xpath|pierce|text)\//.test(option));
  if (css) return css;
  const text = options.find((option) => option.startsWith("text/") || option.startsWith("aria/"));
  return text && "text=" + text.slice(5);
}

/** Chrome DevTools > Recorder > Export as JSON. */
function fromRecorder(recording: { steps: Record<string, unknown>[] }): Imported {
  const drafts: Draft[] = [];
  const skipped: string[] = [];
  for (const step of recording.steps) {
    const target = recorderTarget(step.selectors);
    const value = typeof step.value === "string" ? step.value : undefined;
    if (step.type === "navigate" && typeof step.url === "string") drafts.push({ action: "goto", value: step.url });
    else if ((step.type === "click" || step.type === "doubleClick") && target) drafts.push({ action: "click", target });
    else if (step.type === "change" && target && value !== undefined) drafts.push({ action: "fill", target, value });
    else if (step.type === "hover" && target) drafts.push({ action: "hover", target });
    else if (step.type === "waitForElement" && target) drafts.push({ action: "waitFor", target });
    else if (step.type === "keyDown" && typeof step.key === "string" && /^[A-Za-z]{2,}\d*$/.test(step.key))
      drafts.push({ action: "press", value: step.key });
    else if (!["setViewport", "keyUp", "scroll", "keyDown"].includes(String(step.type))) skipped.push(String(step.type));
  }
  return finish(drafts, skipped);
}

const quoted = String.raw`(?:'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"|` + "`((?:[^`\\\\]|\\\\.)*)`)";
function argument(source: string) {
  const match = new RegExp(`^\\s*${quoted}`).exec(source);
  const value = match?.[1] ?? match?.[2] ?? match?.[3];
  return value?.replace(/\\(.)/g, "$1");
}

function locatorFrom(chain: string): string | undefined {
  const match = /\.(getByRole|getByLabel|getByPlaceholder|getByText|getByTestId|locator)\((.*)$/s.exec(chain);
  if (!match) return;
  const value = argument(match[2]!);
  if (value === undefined) return;
  switch (match[1]) {
    case "getByRole": {
      const name = /name:\s*(.*)$/s.exec(match[2]!);
      const text = name && argument(name[1]!);
      return `role=${value}` + (text ? `[name=${JSON.stringify(text)}]` : "");
    }
    case "getByLabel": return "label=" + value;
    case "getByPlaceholder": return "placeholder=" + value;
    case "getByTestId": return "testid=" + value;
    case "getByText": return "text=" + value;
    default: return value;
  }
}

/** A script saved by `playwright codegen`. It is read as text and never run. */
function fromPlaywright(source: string): Imported {
  const drafts: Draft[] = [];
  const skipped: string[] = [];
  for (const raw of source.split("\n")) {
    const line = raw.trim().replace(/;$/, "");
    if (!/^await\s+(page|expect)\b/.test(line)) continue;
    const goto = /^await\s+page\.goto\((.*)\)$/.exec(line);
    if (goto) {
      const value = argument(goto[1]!);
      if (value) drafts.push({ action: "goto", value });
      continue;
    }
    const url = /^await\s+page\.waitForURL\((.*)\)$/.exec(line);
    if (url && argument(url[1]!)) {
      drafts.push({ action: "waitForUrl", value: argument(url[1]!)!.replace(/^\*+/, "") });
      continue;
    }
    const act = /^await\s+page(\..*)\.(click|fill|check|hover|press|selectOption|waitFor)\((.*)\)$/.exec(line);
    const target = act && locatorFrom(act[1]!);
    const value = act ? argument(act[3]!) : undefined;
    if (!act || !target) skipped.push(line.slice(0, 120));
    else if (act[2] === "fill") drafts.push({ action: "fill", target, value: value ?? "" });
    else if (act[2] === "selectOption" && value !== undefined) drafts.push({ action: "select", target, value });
    else if (act[2] === "press" && value) drafts.push({ action: "press", value });
    else if (act[2] === "click" || act[2] === "check" || act[2] === "hover" || act[2] === "waitFor")
      drafts.push({ action: act[2], target });
    else skipped.push(line.slice(0, 120));
  }
  return finish(drafts, skipped);
}

export function importSteps(source: string): Imported | { error: string } {
  const text = source.trim();
  if (!text) return { error: "Paste a recording first." };
  if (text.length > 200_000) return { error: "This recording is too long." };
  let result: Imported;
  if (text.startsWith("{")) {
    let recording: unknown;
    try {
      recording = JSON.parse(text);
    } catch {
      return { error: "This isn’t valid JSON. Export the recording again." };
    }
    const steps = (recording as { steps?: unknown }).steps;
    if (!Array.isArray(steps)) return { error: "No steps found. Export it from Chrome’s Recorder as JSON." };
    result = fromRecorder({ steps: steps.filter((step) => step && typeof step === "object") });
  } else result = fromPlaywright(text);
  return result.steps.length
    ? result
    : { error: "No steps found. Paste a Chrome Recorder JSON file or a Playwright codegen script." };
}
