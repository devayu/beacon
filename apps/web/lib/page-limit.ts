import "server-only";
import { prisma, type Prisma } from "@beacon/db";
import type { Workspace } from "./workspace";

const live = (organizationId: string) => ({ project: { organizationId }, status: { not: "ARCHIVED" as const } });

/** Pages this workspace uses, or null when its plan doesn't limit them. */
export async function pageUse({ limits, organization }: Workspace) {
  if (limits.pages === null) return null;
  const used = await prisma.route.count({ where: live(organization.id) });
  return { plan: limits.name, limit: limits.pages, used };
}
export type PageUse = NonNullable<Awaited<ReturnType<typeof pageUse>>>;

/** Makes changes that count towards a limit wait for each other. */
export const lockWorkspace = (tx: Prisma.TransactionClient, id: string) =>
  tx.$queryRaw`SELECT id FROM organization WHERE id = ${id} FOR UPDATE`;

/** Why these pages don't fit the plan, or null when they do. */
export async function overLimit(tx: Prisma.TransactionClient, { limits, organization }: Workspace, pages: number, scheduled = 0) {
  if (limits.pages !== null) {
    const used = await tx.route.count({ where: live(organization.id) });
    if (used + pages > limits.pages)
      return `The ${limits.name} plan includes ${limits.pages} pages and ${used} are in use. Upgrade in Billing to add more.`;
  }
  if (scheduled && limits.scheduled !== null) {
    const used = await tx.route.count({
      where: { project: { organizationId: organization.id }, nextScanAt: { not: null } },
    });
    if (used + scheduled > limits.scheduled)
      return `The ${limits.name} plan monitors ${limits.scheduled} ${limits.scheduled === 1 ? "page" : "pages"}. Turn off monitoring for these, or upgrade in Billing.`;
  }
  return null;
}
