import { prisma } from "@beacon/db";
import { capturesWhere } from "@/lib/capture-access";
import { fileResponse } from "@/lib/file-response";

/** Assessment evidence, and logos for the workspace's own screens. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const access = await capturesWhere();
  if (!access?.project) return new Response("Sign in required", { status: 401 });
  const { id } = await params;
  const file = await prisma.attachment.findFirst({
    where: {
      id,
      OR: [
        { result: { assessment: { project: access.project } } },
        { resultId: null, organizationId: { in: access.project.OR.map((item) => item.organizationId) } },
      ],
    },
  });
  return file ? fileResponse(file) : new Response("Not found", { status: 404 });
}
