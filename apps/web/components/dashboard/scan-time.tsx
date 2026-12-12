"use client";
import { useEffect, useState } from "react";
import { formatDistanceToNowStrict } from "date-fns";

export function dateLabel(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}
function shortAge(ms: number) {
  const m = Math.floor(ms / 60000);
  if (m < 1) return "now";
  if (m < 60) return m + "m";
  const h = Math.floor(m / 60);
  if (h < 24) return h + "h";
  const d = Math.floor(h / 24);
  return d < 30 ? d + "d" : Math.floor(d / 30) + "mo";
}
export function ScanTime({ date, short = false }: { date: Date; short?: boolean }) {
  const [now, setNow] = useState<number>();
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  return (
    <time
      dateTime={date.toISOString()}
      title={dateLabel(date)}
      suppressHydrationWarning
    >
      {short
        ? now
          ? shortAge(now - date.getTime())
          : ""
        : now && now - date.getTime() < 60000
        ? "just now"
        : formatDistanceToNowStrict(date, { addSuffix: true })}
    </time>
  );
}
