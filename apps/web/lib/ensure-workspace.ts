import "server-only";
import { prisma } from "@beacon/db";

/** Every account has at least one workspace. Safe when two requests race. */
export async function ensureWorkspace(user: { id: string; name: string }) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "user" WHERE id = ${user.id} FOR UPDATE`;
    const existing = await tx.member.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: "asc" },
      select: { organizationId: true },
    });
    if (existing) return existing.organizationId;
    const name = user.name.trim().split(/\s+/)[0];
    const { id } = await tx.organization.create({
      data: {
        name: name ? `${name}’s workspace` : "My workspace",
        members: { create: { userId: user.id, role: "OWNER" } },
      },
    });
    return id;
  });
}
