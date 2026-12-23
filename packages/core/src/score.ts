export const impacts = ["CRITICAL", "SERIOUS", "MODERATE", "MINOR"] as const;
export type Impact = (typeof impacts)[number];

// Beacon's own health score. It is a product signal, not proof of conformance.
export const ruleCost: Record<Impact, number> = { CRITICAL: 12, SERIOUS: 7, MODERATE: 3, MINOR: 1 };
export const repeatedAt = 5;

/** Every failing rule costs points once, and half as much again when it hits
 * five or more elements. A page starts at 100 and can't go below 0. */
export function pageScore(findings: { impact: Impact; count: number }[]) {
  const cost = findings.reduce(
    (sum, { impact, count }) => sum + ruleCost[impact] * (count >= repeatedAt ? 1.5 : 1),
    0,
  );
  return Math.max(0, Math.round(100 - cost));
}

/** A site is the average of its pages. High priority pages count twice. */
export function siteScore(pages: { score: number | null; high?: boolean }[]) {
  let total = 0;
  let weight = 0;
  for (const { score, high } of pages) {
    if (score === null) continue;
    total += score * (high ? 2 : 1);
    weight += high ? 2 : 1;
  }
  return weight ? Math.round(total / weight) : null;
}

export function scoreLabel(score: number) {
  return score >= 90 ? "Good" : score >= 70 ? "Fair" : score >= 50 ? "Poor" : "Failing";
}
