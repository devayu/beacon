export const roles = ["OWNER", "ADMIN", "DEVELOPER", "AUDITOR", "VIEWER"] as const;
export type Role = (typeof roles)[number];
export const roleNames: Record<Role, { name: string; detail: string }> = {
  OWNER: { name: "Owner", detail: "Everything, including billing and deleting the workspace" },
  ADMIN: { name: "Admin", detail: "Websites, credentials, integrations and the team" },
  DEVELOPER: { name: "Developer", detail: "Add pages, run scans, work on issues" },
  AUDITOR: { name: "Auditor", detail: "Run scans, review issues, sign off assessments" },
  VIEWER: { name: "Viewer", detail: "Read reports and issues" },
};

const grants = {
  /** Start, pause and cancel scans. */
  scan: ["OWNER", "ADMIN", "DEVELOPER", "AUDITOR"],
  /** Change an issue's status, owner, labels and comments. */
  triage: ["OWNER", "ADMIN", "DEVELOPER", "AUDITOR"],
  /** Add websites and pages, change schedules, journeys and settings. */
  edit: ["OWNER", "ADMIN", "DEVELOPER"],
  /** Record and sign off manual checks. */
  assess: ["OWNER", "ADMIN", "DEVELOPER", "AUDITOR"],
  /** Create, share and schedule reports. */
  report: ["OWNER", "ADMIN", "DEVELOPER", "AUDITOR"],
  /** Test credentials, API keys and integrations. */
  secrets: ["OWNER", "ADMIN"],
  /** Delete websites, manage members and workspace settings. */
  admin: ["OWNER", "ADMIN"],
  billing: ["OWNER"],
} satisfies Record<string, Role[]>;
export type Permission = keyof typeof grants;
export function allows(role: Role, permission: Permission) {
  return (grants[permission] as Role[]).includes(role);
}
export function grantsFor(role: Role) {
  return Object.fromEntries(
    Object.entries(grants).map(([permission, allowed]) => [permission, (allowed as Role[]).includes(role)]),
  ) as Record<Permission, boolean>;
}
