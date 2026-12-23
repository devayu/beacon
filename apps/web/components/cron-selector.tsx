"use client";

import { useId, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Segmented } from "@/components/lens/segmented";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getDaySuffix, parseCron } from "@/lib/cron";
import { easeOut } from "@/lib/motion";

const weekdays = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const intervals = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];
const custom = { value: "custom", label: "Custom" };

export function CronSelector({
  defaultValue,
  allowCustom = false,
}: {
  defaultValue?: string;
  allowCustom?: boolean;
}) {
  const cronId = useId();
  const dayId = useId();
  const timeId = useId();
  const initial = parseCron(defaultValue ?? "0 9 * * 0");
  const [repeat, setRepeat] = useState(initial?.frequency ?? "weekly");
  const [weekday, setWeekday] = useState(initial?.dayOfWeek ?? "0");
  const [monthDay, setMonthDay] = useState(initial?.dayOfMonth ?? "1");
  const reduced = useReducedMotion();
  const weekly = repeat === "weekly";

  return (
    <div className="grid gap-3">
      <input type="hidden" name="repeat" value={repeat} />
      <Segmented
        label="Scan frequency"
        value={repeat}
        onChange={setRepeat}
        options={allowCustom ? [...intervals, custom] : intervals}
      />
      {repeat === "custom" ? (
        <div className="grid gap-2">
          <Label htmlFor={cronId}>Cron schedule in UTC</Label>
          <Input
            id={cronId}
            name="cron"
            className="font-mono"
            required
            spellCheck={false}
            autoComplete="off"
            placeholder="0 9 * * 1-5"
            aria-describedby={cronId + "-hint"}
            defaultValue={initial?.frequency === "custom" ? defaultValue : ""}
          />
          <p id={cronId + "-hint"} className="text-[13px] text-ink-3">
            Minute, hour, day, month, weekday. 0 9 * * 1-5 is 09:00 on weekdays.
          </p>
        </div>
      ) : (
      <div className="grid grid-cols-2 gap-3">
        {repeat !== "daily" && (
          <motion.div
            key={repeat}
            initial={reduced ? false : { opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: easeOut }}
            className="grid min-w-0 gap-2"
          >
            <Label htmlFor={dayId}>
              {weekly ? "Weekday" : "Day of month"}
            </Label>
            <Select
              name="day"
              value={weekly ? weekday : monthDay}
              onValueChange={weekly ? setWeekday : setMonthDay}
            >
              <SelectTrigger id={dayId} className="w-full min-w-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {weekly
                  ? weekdays.map((day, i) => (
                      <SelectItem key={day} value={String(i)}>
                        {day}
                      </SelectItem>
                    ))
                  : Array.from({ length: 31 }, (_, i) => (
                      <SelectItem key={i} value={String(i + 1)}>
                        {i + 1}
                        {getDaySuffix(i + 1)}
                      </SelectItem>
                    ))}
              </SelectContent>
            </Select>
          </motion.div>
        )}
        <div
          className={
            repeat === "daily" ? "col-span-2 grid gap-2" : "grid min-w-0 gap-2"
          }
        >
          <Label htmlFor={timeId}>Time</Label>
          <Input
            id={timeId}
            type="time"
            name="time"
            required
            defaultValue={initial?.time ?? "09:00"}
          />
        </div>
      </div>
      )}
    </div>
  );
}
