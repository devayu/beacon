import db from "../generated/prisma/index.js";

const prisma = new db.PrismaClient();
// Everyone works in a workspace. Give each existing account its own, then move
// its projects in. URLs and scan IDs stay intact. Safe to rerun after db push.
async function workspaceFor(userId) {
  const member = await prisma.member.findFirst({
    where: { userId, role: "OWNER" },
    orderBy: { createdAt: "asc" },
  });
  if (member) return member.organizationId;
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  const { id } = await prisma.organization.create({
    data: {
      name: `${user.name || "My"}’s workspace`.replace("My’s", "My"),
      members: { create: { userId, role: "OWNER" } },
    },
  });
  return id;
}

try {
  for (const { id, userId } of await prisma.project.findMany({
    where: { organizationId: null },
    select: { id: true, userId: true },
  }))
    await prisma.project.update({
      where: { id },
      data: { organizationId: await workspaceFor(userId) },
    });

  const pages = await prisma.route.findMany({
    where: { projectId: null, user: { isAnonymous: { not: true } } },
    select: { id: true, url: true, userId: true },
  });
  for (const { id, userId, url } of pages) {
    const site = URL.parse(url);
    if (!site?.host) continue;
    const organizationId = await workspaceFor(userId);
    const project = await prisma.project.upsert({
      where: { organizationId_host: { organizationId, host: site.host } },
      create: { organizationId, userId, host: site.host },
      update: {},
    });
    await prisma.route.updateMany({
      where: { id, projectId: null },
      data: { projectId: project.id },
    });
  }
} finally {
  await prisma.$disconnect();
}
