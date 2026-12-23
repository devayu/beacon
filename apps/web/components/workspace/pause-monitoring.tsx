"use client";

import { Pause, Play } from "lucide-react";
import { setMonitoringPaused } from "@/app/actions/route/manage";
import { ActionButton } from "@/components/kit/form";

export function PauseMonitoring({ id, paused }: { id: string; paused: boolean }) {
  return (
    <ActionButton permission="edit" action={() => setMonitoringPaused(id, !paused)} done={paused ? "Monitoring resumed" : "Monitoring paused"}>
      {paused ? <Play /> : <Pause />} {paused ? "Resume" : "Pause"}
    </ActionButton>
  );
}
