import { prisma } from "@beacon/db";
import { getSharedReport } from "@/app/dal/reports";
import { fileResponse } from "@/lib/file-response";

export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const report = await getSharedReport((await params).token);
  const id = report?.data.brand.logoId;
  const file = id && (await prisma.attachment.findFirst({ where: { id, resultId: null, organizationId: report.organizationId } }));
  return file ? fileResponse(file) : new Response("Not found", { status: 404 });
}
