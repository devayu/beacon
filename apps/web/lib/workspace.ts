import "server-only";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { cache } from "react";
import { allows, limitsFor, type Permission } from "@beacon/core";
import { prisma, type MemberRole, type Prisma } from "@beacon/db";
import { billingReady } from "./billing";
import { ensureWorkspace } from "./ensure-workspace";
import { checkUnauthorizedAccess } from "./get-session";

export const workspaceCookie = "beacon-workspace";

const memberships = (userId: string) =>
  prisma.member.findMany({
    where: { userId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { role: true, projectIds: true, organization: true },
  });

/** Who is asking, where they're working and what they may do there. */
export const getWorkspace = cache(async () => {
  const user = await checkUnauthorizedAccess();
  let all = await memberships(user.id);
  if (!all.length) {
    await ensureWorkspace(user);
    all = await memberships(user.id);
  }
  const chosen = (await cookies()).get(workspaceCookie)?.value;
  const current = all.find((m) => m.organization.id === chosen) ?? all[0]!;
  const { organization, role, projectIds } = current;
  const restricted = role !== "OWNER" && projectIds.length > 0;
  return {
    user: { id: user.id, name: user.name, email: user.email },
    organization,
    role: role as MemberRole,
    restricted,
    limits: limitsFor(organization.plan, billingReady),
    all: all.map((m) => ({ id: m.organization.id, name: m.organization.name, role: m.role })),
    can: (permission: Permission) => allows(role, permission),
    canUse: (projectId: string) => !restricted || projectIds.includes(projectId),
    projectWhere: {
      organizationId: organization.id,
      ...(restricted ? { id: { in: projectIds } } : {}),
    } satisfies Prisma.ProjectWhereInput,
  };
});
export type Workspace = Awaited<ReturnType<typeof getWorkspace>>;

/** The workspace, or null when this person's role doesn't allow it. */
export async function allowed(permission: Permission) {
  const workspace = await getWorkspace();
  return workspace.can(permission) ? workspace : null;
}
export const denied = { error: "You don’t have permission to do this. Ask a workspace admin." };
export const unavailable = { error: "This item changed. Refresh and try again." };

export function audit(
  workspace: Workspace,
  action: string,
  target: string,
  projectId?: string | null,
  tx: Prisma.TransactionClient = prisma,
) {
  return tx.auditEvent.create({
    data: {
      organizationId: workspace.organization.id,
      projectId,
      actor: workspace.user.name || workspace.user.email,
      action,
      target,
    },
  });
}

/** One of this workspace's websites, when this person may see it. */
export async function findWebsite(workspace: Workspace, id: unknown) {
  if (typeof id !== "string") return null;
  return prisma.project.findFirst({ where: { AND: [workspace.projectWhere, { id }] } });
}

/** Everything on screen is a live summary, so refresh all of it. */
export function refreshed() {
  revalidatePath("/", "layout");
  return { error: null };
}
