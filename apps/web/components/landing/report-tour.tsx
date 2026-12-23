"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SevDot } from "@/components/lens";
import { impactNames, type Impact } from "@/lib/issues";
import { CLEAR_MS, demoFindings, LensDemo, sweepMark } from "./lens-demo";
import { isStill, useStill } from "./motion-setting";
import { ScrollTour, type TourStop } from "./scroll-tour";

const COUNT = demoFindings.length;

const weight: Record<Impact, string> = {
  CRITICAL: "Stops someone completing a task",
  SERIOUS: "Possible, but only with real effort",
  MODERATE: "Slows people down",
  MINOR: "A small snag along the way",
};

const stops: TourStop[] = demoFindings.map((f) => ({
  key: f.k,
  target: f.k,
  label: `${impactNames[f.impact]}, ${f.title}`,
  sev: f.impact,
  kicker: (
    <>
      <b>{impactNames[f.impact]}</b>
      {weight[f.impact]}
    </>
  ),
  title: f.headline,
  text: f.why,
  code: (
    <>
      <span className="sr-only">Suggested fix: </span>
      {f.fix}
    </>
  ),
}));

/** One page: its six findings, one at a time. */
export function ReportTour() {
  const still = useStill();
  // Before the script runs the page waits behind glass ("idle"); it scans
  // once, when the report first comes into view.
  const [phase, setPhase] = useState<"idle" | "on" | "off">("idle");
  const [waiting, setWaiting] = useState(true);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const glass = still ? "off" : phase;
  const scanning = !still && waiting;

  useEffect(() => {
    setPhase((now) => (now === "off" ? now : "on"));
    return () => clearTimeout(timer.current);
  }, []);

  const scan = useCallback(() => {
    setPhase("off");
    if (!isStill()) sweepMark();
    timer.current = setTimeout(() => setWaiting(false), CLEAR_MS);
  }, []);

  return (
    <ScrollTour
      id="demo"
      name="Sample report"
      url="northwind.app/signup"
      opening={{
        title: "Most barriers are invisible to the people who build them.",
        text: "Beacon found six on this page.",
      }}
      stops={stops}
      closing={{
        title: "Fixed, and checked again.",
        text: "Rescan after you ship. Beacon marks what’s gone and what isn’t.",
      }}
      onEnter={scan}
      status={({ stop }) => {
        const f = demoFindings[stop - 1];
        if (scanning)
          return (
            <>
              <span className="spinner" /> Scanning…
            </>
          );
        if (stop > COUNT)
          return (
            <>
              <SevDot impact="OK" /> {COUNT} fixed
            </>
          );
        return (
          <>
            <SevDot impact={(f ?? demoFindings[0]!).impact} />
            {f ? `Finding ${stop} of ${COUNT}` : `${COUNT} findings`}
          </>
        );
      }}
    >
      {({ stop, goTo, onMeasure }) => (
        <LensDemo
          active={stop > COUNT ? -1 : stop - 1}
          onSelect={(index) => goTo(index + 1)}
          onMeasure={onMeasure}
          scanning={scanning}
          glass={glass}
          fixed={stop > COUNT}
        />
      )}
    </ScrollTour>
  );
}
