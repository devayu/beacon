"use server";
import { getScanQueue } from "@/app/redis/queue";
import { ServerActionResponse } from "@/lib/error";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { delCache, setCache } from "@beacon/redis";
import { v4 as uuidv4 } from "uuid";

export const scheduleScan = async (
  id: string
): Promise<
  ServerActionResponse<{
    jobId: string;
    status: string;
    statusId: string;
    url: string;
  }>
> => {
  const user = await checkUnauthorizedAccess();

  const existingRoute = await prisma.route.findFirst({
    where: { id, userId: user.id },
  });
  if (!existingRoute) {
    return { error: "Invalid route" };
  }
  const { url } = existingRoute;
  logger.info(`Adding scan job for URL: ${url}`);
  const jobStatusId = uuidv4();

  const statusKey = `scan:${user.id}:${jobStatusId}`;
  const { id: jobDbId } = await prisma.scanJob.create({
    data: {
      routeId: id,
      userId: user.id,
    },
  });

  try {
    await setCache(
      statusKey,
      { step: "PENDING", progress: 0, message: "Waiting for scanner..." },
      7200
    );
    const job = await getScanQueue().add(jobStatusId, {
      url,
      timestamp: new Date().toISOString(),
      statusId: statusKey,
      jobDbId,
    });
    if (!job.id) {
      throw new Error("Missing job ID");
    }
    return {
      jobId: job.id,
      status: "QUEUED",
      statusId: jobStatusId,
      url,
    };
  } catch {
    await prisma.scanJob.update({
      where: { id: jobDbId },
      data: { status: "FAILED" },
    });
    await delCache(statusKey);
    return { error: "Could not schedule scan" };
  }
};
