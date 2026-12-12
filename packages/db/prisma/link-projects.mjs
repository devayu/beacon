import db from "../generated/prisma/index.js";

const prisma = new db.PrismaClient();
try {
  // Keep legacy URLs and scan IDs intact. Safe to rerun after db push.
  const pages = await prisma.route.findMany({
    where: { projectId: null },
    select: { id: true, url: true, userId: true },
  });
  for (const { id, userId, url } of pages) {
    const site = URL.parse(url);
    if (!site?.host) continue;
    const key = { userId, host: site.host };
    const project = await prisma.project.upsert({
      where: { userId_host: key },
      create: key,
      update: {},
    });
    await prisma.route.updateMany({
      where: { id, userId, projectId: null },
      data: { projectId: project.id },
    });
  }
} finally {
  await prisma.$disconnect();
}
