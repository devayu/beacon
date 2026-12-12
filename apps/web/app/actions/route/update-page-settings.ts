"use server";

import { nextScanTime, prisma } from "@beacon/db";
import { revalidatePath } from "next/cache";
import { getRouteById } from "@/app/dal/routes/get-routes";
import { generateCron } from "@/lib/cron";
import { pageSettingsSchema } from "@/lib/zod-schemas";

export async function updatePageSettings(id: string, form: FormData) {
  const parsed = pageSettingsSchema.safeParse({
    id,
    name: form.get("name"),
    type: form.get("type") === "none" ? "" : form.get("type"),
    time: form.get("time"),
    schedule: { repeat: form.get("repeat"), day: form.get("day") },
  });
  if (!parsed.success)
    return { error: "Check the page details and scan time." };

  const route = await getRouteById(parsed.data.id);
  if (!route) return { error: "This page is no longer available." };

  const { name, type, time, schedule } = parsed.data;
  const frequency = generateCron(
    schedule.repeat,
    time,
    schedule.repeat === "weekly" ? schedule.day : undefined,
    schedule.repeat === "monthly" ? schedule.day : undefined,
  );
  const previous = route.metadata;
  await prisma.route.update({
    where: { id: route.id, userId: route.userId },
    data: {
      nextScanAt: form.has("monitor") ? nextScanTime(frequency) : null,
      metadata: {
        ...(previous && typeof previous === "object" && !Array.isArray(previous)
          ? previous
          : {}),
        name,
        type,
        frequency,
      },
    },
  });
  revalidatePath("/routes", "layout");
  return { error: null };
}
