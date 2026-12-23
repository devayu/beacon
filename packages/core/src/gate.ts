import { z } from "zod";
import { impacts, type Impact } from "./score";

const limit = z.number().int().min(0).nullable();
/** The most new findings allowed at each severity. null means any number. */
export const gateSchema = z.object({
  critical: limit.default(0),
  serious: limit.default(0),
  moderate: limit.default(3),
  minor: limit.default(null),
  minScore: z.number().int().min(0).max(100).nullable().default(null),
});
/** One run's own limits, with anything left out taken from the website's gate. */
export const gateOverrideSchema = z
  .strictObject({ critical: limit, serious: limit, moderate: limit, minor: limit, minScore: z.number().int().min(0).max(100).nullable() })
  .partial();
export type GatePolicy = z.infer<typeof gateSchema>;
export const defaultGate: GatePolicy = gateSchema.parse({});

export type GateResult = { passed: boolean; reasons: string[] };

/** Fails only on what got worse than the baseline. */
export function evaluateGate(
  policy: GatePolicy,
  result: { added: Partial<Record<Impact, number>>; score: number | null; incomplete?: number },
): GateResult {
  const reasons: string[] = [];
  for (const impact of impacts) {
    const key = impact.toLowerCase() as "critical" | "serious" | "moderate" | "minor";
    const allowed = policy[key];
    const count = result.added[impact] ?? 0;
    if (allowed !== null && count > allowed)
      reasons.push(`${count} new ${key} ${count === 1 ? "finding" : "findings"}, ${allowed} allowed`);
  }
  if (policy.minScore !== null && result.score !== null && result.score < policy.minScore)
    reasons.push(`Health score ${result.score}, at least ${policy.minScore} required`);
  // A page that couldn't be scanned was never checked, so it can't pass.
  if (result.incomplete)
    reasons.push(`${result.incomplete} ${result.incomplete === 1 ? "page" : "pages"} could not be scanned`);
  return { passed: !reasons.length, reasons };
}
