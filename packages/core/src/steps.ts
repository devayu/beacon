import { z } from "zod";

// A journey is data, never code: each step maps to one allowed browser action.
const target = z.string().trim().min(1, "Choose an element.").max(500);
const text = z.string().max(2000);
const base = {
  id: z.string().min(1).max(40),
  label: z.string().trim().max(120).default(""),
  /** Skip this step when the element isn't on the page. */
  onlyIf: z.string().trim().max(500).optional(),
  /** Carry on when this step fails. */
  optional: z.boolean().optional(),
};
export const stepSchema = z.discriminatedUnion("action", [
  z.object({ ...base, action: z.literal("goto"), value: text.min(1, "Enter a path.") }),
  // allow: a person confirmed that this click may change data.
  z.object({ ...base, action: z.literal("click"), target, allow: z.boolean().optional() }),
  z.object({ ...base, action: z.literal("fill"), target, value: text }),
  z.object({ ...base, action: z.literal("select"), target, value: text }),
  z.object({ ...base, action: z.literal("check"), target }),
  z.object({ ...base, action: z.literal("hover"), target }),
  z.object({ ...base, action: z.literal("press"), value: z.string().regex(/^[\w+ ]{1,40}$/, "Enter a key, like Enter or Tab.") }),
  z.object({ ...base, action: z.literal("waitFor"), target }),
  z.object({ ...base, action: z.literal("waitForUrl"), value: text.min(1, "Enter part of the address.") }),
  z.object({ ...base, action: z.literal("scan") }),
]);
export type Step = z.infer<typeof stepSchema>;
export type StepAction = Step["action"];
export const maxSteps = 60;
/** How many of a journey's newest runs keep their replay. */
export const replayedRuns = 10;
export const stepsSchema = z.array(stepSchema).max(maxSteps, `Use at most ${maxSteps} steps.`);

export const actionNames: Record<StepAction, string> = {
  goto: "Open page",
  click: "Click",
  fill: "Type text",
  select: "Choose option",
  check: "Tick box",
  hover: "Hover",
  press: "Press key",
  waitFor: "Wait for element",
  waitForUrl: "Wait for address",
  scan: "Scan this state",
};

export function describeStep(step: Step) {
  if (step.label) return step.label;
  const name = actionNames[step.action];
  if (step.action === "scan") return name;
  if (step.action === "fill" || step.action === "select") return `${name} in ${step.target}`;
  return `${name}: ${"target" in step ? step.target : step.value}`;
}

/** Fills {{NAME}} from the environment. An unknown name is a mistake, not empty text. */
export function fillTemplate(value: string, variables: Record<string, string>) {
  return value.replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_, name: string) => {
    if (!Object.hasOwn(variables, name)) throw new Error(`{{${name}}} isn’t set in this environment`);
    return variables[name]!;
  });
}

// Shown on the button itself. Blocked unless the step says it's allowed.
const risky =
  /\b(pay|purchase|buy now|place (your )?order|order now|delete|remove account|close account|deactivate|unsubscribe|transfer|withdraw|send (money|invite|message|email)|publish|refund)\b/i;
export const looksRisky = (name: string) => risky.test(name);
