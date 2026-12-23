import { capturesWhere } from "@/lib/capture-access";
import { prisma } from "@beacon/db";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export async function GET(
  _: Request,
  { params }: { params: Promise<{ filename: string }> }
) {
  const access = await capturesWhere();
  if (!access) return new Response(null, { status: 401 });

  const { filename } = await params;
  if (!/^[a-f0-9-]+(?:_violations|_thumb)?\.(?:png|webp)$/.test(filename)) {
    return new Response(null, { status: 400 });
  }
  const url = `/api/screenshots/${filename}`;
  const found =
    (await prisma.scanJob.findFirst({
      where: {
        AND: [
          access.scan,
          { OR: [{ screenshotUrl: url }, { thumbnailUrl: url }, { violationsScreenshotUrl: url }] },
        ],
      },
      select: { id: true },
    })) ??
    (access.project &&
      (await prisma.journeyCheckpoint.findFirst({
        where: {
          run: { journey: { project: access.project } },
          OR: [{ screenshotUrl: url }, { thumbnailUrl: url }],
        },
        select: { id: true },
      })));
  if (!found) return new Response(null, { status: 404 });

  const path = join(
    process.cwd(),
    "..",
    "scanner-engine",
    "accessibility-reports",
    "screenshots",
    filename
  );
  try {
    const image = await readFile(path);
    return new Response(new Uint8Array(image), {
      headers: {
        "Content-Type": filename.endsWith(".webp") ? "image/webp" : "image/png",
        "Cache-Control": "private, max-age=3600, immutable",
        Vary: "Cookie",
      },
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return new Response(null, { status: 404 });
    }
    throw error;
  }
}
