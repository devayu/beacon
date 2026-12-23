import { prisma } from "@beacon/db";
import { withKey } from "@/lib/api";

export const GET = withKey(async ({ projectWhere }) => {
  const websites = await prisma.project.findMany({
    where: projectWhere, orderBy: { createdAt: "asc" },
    select: {
      id: true, name: true, host: true, standard: true,
      environments: { select: { id: true, name: true, kind: true, baseUrl: true } },
      routes: { where: { status: { not: "ARCHIVED" } }, orderBy: { url: "asc" }, select: { id: true, url: true, status: true } },
    },
  });
  return Response.json({ websites: websites.map(({ routes, ...website }) => ({ ...website, pages: routes })) });
});
