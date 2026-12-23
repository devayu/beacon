import { nextScanTime } from "@beacon/db";
import { generateCron } from "./cron";
import { scheduleSchema } from "./zod-schemas";

/** Reads what CronSelector submits. Custom schedules are checked here, and
 * can't ask for a scan more than once an hour. */
export function cronFrom(form: FormData): string | { error: string } {
  if (form.get("repeat") === "custom") {
    const cron = String(form.get("cron") ?? "").trim().replace(/\s+/g, " ");
    if (cron.split(" ").length !== 5) return { error: "Enter five values, like 0 9 * * 1-5." };
    try {
      let last = nextScanTime(cron);
      for (let i = 0; i < 12; i++) {
        const next = nextScanTime(cron, last);
        if (next.getTime() - last.getTime() < 3_600_000)
          return { error: "Schedules can run at most once an hour." };
        last = next;
      }
    } catch {
      return { error: "This schedule isn’t valid. Use five values, like 0 9 * * 1-5." };
    }
    return cron;
  }
  const parsed = scheduleSchema.safeParse({
    time: form.get("time"),
    schedule: { repeat: form.get("repeat"), day: form.get("day") },
  });
  if (!parsed.success) return { error: "Check the scan time." };
  const { time, schedule } = parsed.data;
  return generateCron(
    schedule.repeat,
    time,
    schedule.repeat === "weekly" ? schedule.day : undefined,
    schedule.repeat === "monthly" ? schedule.day : undefined,
  );
}
