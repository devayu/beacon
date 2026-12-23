export const plans = {
  FREE: {
    name: "Free", detail: "Full testing for a small site",
    pages: 3, savedScans: 10, members: 1, scheduled: 1, journeys: false, ci: 50, exports: ["csv"], sso: false, whiteLabel: false,
  },
  PRO: {
    name: "Pro", detail: "For one product and a small team",
    pages: 100, savedScans: 500, members: 3, scheduled: null, journeys: true, ci: null, exports: ["csv", "json", "pdf"], sso: false, whiteLabel: false,
  },
  TEAM: {
    name: "Team", detail: "For teams with several websites",
    pages: 1000, savedScans: 5000, members: null, scheduled: null, journeys: true, ci: null, exports: ["csv", "json", "pdf"], sso: false, whiteLabel: true,
  },
  ENTERPRISE: {
    name: "Enterprise", detail: "Custom limits and white-label reports",
    pages: null, savedScans: null, members: null, scheduled: null, journeys: true, ci: null, exports: ["csv", "json", "pdf"], sso: true, whiteLabel: true,
  },
} as const satisfies Record<string, PlanLimits>;

export type PlanLimits = {
  name: string; detail: string;
  /** null means no limit. */
  pages: number | null; savedScans: number | null; members: number | null; scheduled: number | null;
  journeys: boolean; ci: number | null; exports: readonly ("csv" | "json" | "pdf")[]; sso: boolean; whiteLabel: boolean;
};
export type Plan = keyof typeof plans;

/** Without billing there is no way to upgrade, so nothing is limited. */
export function limitsFor(plan: Plan, billing: boolean): PlanLimits {
  return billing ? plans[plan] : { ...plans.ENTERPRISE };
}
