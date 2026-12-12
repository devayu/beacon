"use server";
import { generateCron } from "@/lib/cron";
import { ServerActionResponse } from "@/lib/error";
import { checkUnauthorizedAccess } from "@/lib/get-session";
import { registerRouteSchema, RegisterRouteFormValues } from "@/lib/zod-schemas";
import { prisma } from "@beacon/db";
import { logger } from "@beacon/logger";
import { revalidatePath } from "next/cache";
export const registerRoute = async (
  formData: RegisterRouteFormValues
): Promise<ServerActionResponse<{ id: string; registerdUrl: string }>> => {
  const user = await checkUnauthorizedAccess();
  const parsed = registerRouteSchema.safeParse(formData);
  if (!parsed.success) return { error: "Enter a valid HTTP or HTTPS URL" };
  const { url, name, type } = parsed.data;
  const existingRoute = await prisma.route.findFirst({
    where: {
      url,
      userId: user.id,
    },
  });
  if (existingRoute) {
    return {
      error:
        "This URL is already registered. Open it from Routes or enter a different URL.",
    };
  }
  // Generate default cron expression for weekly Sunday at 9 AM
  const defaultCron = generateCron("weekly", "09:00", "0");

  logger.info(`Registering route: ${url}`);
  const { id, url: registerdUrl } = await prisma.route.create({
    data: {
      url: url,
      userId: user.id,
      metadata: {
        name,
        type,
        frequency: defaultCron,
      },
    },
  });
  revalidatePath("/routes", "layout");
  return {
    id,
    registerdUrl,
  };
};
