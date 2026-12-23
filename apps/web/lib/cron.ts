export const generateCron = (
  frequency: string,
  time: string,
  dayOfWeek?: string,
  dayOfMonth?: string
): string => {
  const [hours, minutes] = time.split(":").map(Number);

  switch (frequency) {
    case "daily":
      return `${minutes} ${hours} * * *`;
    case "weekly":
      return `${minutes} ${hours} * * ${dayOfWeek || "1"}`;
    case "monthly":
      return `${minutes} ${hours} ${dayOfMonth || "1"} * *`;
    default:
      return `${minutes} ${hours} * * *`;
  }
};

export const parseCron = (cronExpression: string) => {
  const parts = cronExpression.split(" ");
  if (parts.length !== 5) return null;

  const [minute, hour, day, month, dayOfWeek] = parts;
  const number = /^\d+$/;
  if (
    !number.test(minute!) || !number.test(hour!) || month !== "*" ||
    (day !== "*" && (!number.test(day!) || dayOfWeek !== "*")) ||
    (dayOfWeek !== "*" && !/^[0-6]$/.test(dayOfWeek!))
  )
    return { frequency: "custom", time: "09:00" };

  const time = `${hour?.padStart(2, "0")}:${minute?.padStart(2, "0")}`;

  if (dayOfWeek !== "*") {
    return { frequency: "weekly", time, dayOfWeek };
  } else if (day !== "*") {
    return { frequency: "monthly", time, dayOfMonth: day };
  } else {
    return { frequency: "daily", time };
  }
};

export const getDaySuffix = (day: number) => {
  if (day >= 11 && day <= 13) {
    return "th";
  }
  switch (day % 10) {
    case 1:
      return "st";
    case 2:
      return "nd";
    case 3:
      return "rd";
    default:
      return "th";
  }
};

/** "Weekly on Monday at 09:00 UTC" */
export function describeCron(cron: string | undefined) {
  const parsed = cron && parseCron(cron);
  if (!parsed) return "Not scheduled";
  const { frequency, time, dayOfWeek, dayOfMonth } = parsed;
  if (frequency === "custom") return `Custom, ${cron} UTC`;
  if (frequency === "weekly") {
    const day = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][Number(dayOfWeek)];
    return `Every ${day} at ${time} UTC`;
  }
  if (frequency === "monthly") return `Monthly on the ${dayOfMonth}${getDaySuffix(Number(dayOfMonth))} at ${time} UTC`;
  return `Every day at ${time} UTC`;
}
