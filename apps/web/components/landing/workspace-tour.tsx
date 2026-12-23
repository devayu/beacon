"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { Pause, Play } from "lucide-react";
import { SevDot } from "@/components/lens";
import { Button } from "@/components/ui/button";
import { useStill } from "./motion-setting";
import { TourStage } from "./tour-stage";
import { FIX_ROW, NEW_PAGES, ROWS, WorkspaceDemo } from "./workspace-demo";
import styles from "./tour.module.css";

const SCAN = 2;
const FIX = 5;

/** `dwell` is how long a step stays while the tour plays by itself: long
 *  enough for its scene and a slow read of its line. */
const steps = [
  {
    target: "import",
    title: "Import pages",
    text: "Beacon lists the pages in your sitemap. Pick the ones that matter.",
    dwell: 5000,
  },
  {
    target: "rows",
    title: "Scan them together",
    text: "Every page opens in a real browser, in light and in dark.",
    dwell: 5200,
  },
  {
    target: "totals",
    title: "Rank by impact",
    text: "Critical findings stop people. Minor ones can wait.",
    dwell: 4400,
  },
  {
    target: "watch",
    title: "Scan on a schedule",
    text: "Daily, weekly or monthly, at the time you pick.",
    dwell: 4400,
  },
  {
    target: "fix",
    title: "Verify a fix",
    text: "Rescan after you ship. What’s fixed drops off, and every scan stays in the history.",
    dwell: 5800,
  },
];
const DONE = steps.length + 1;

/** Plays a step's little scene: counts up to `count` while the step is on
 *  screen, and starts over the next time it is reached. */
function useScene(on: boolean, count: number, first: number, gap: number) {
  const still = useStill();
  const [step, setStep] = useState(0);
  useEffect(() => {
    if (!on) return;
    if (still) {
      setStep(count);
      return;
    }
    const timers = Array.from({ length: count }, (_, i) =>
      setTimeout(() => setStep(i + 1), first + i * gap),
    );
    return () => {
      timers.forEach(clearTimeout);
      setStep(0);
    };
  }, [on, count, first, gap, still]);
  return step;
}

function Scene({
  stop,
  live,
  onMeasure,
  onProgress,
}: {
  stop: number;
  live: boolean;
  onMeasure: React.ComponentProps<typeof WorkspaceDemo>["onMeasure"];
  onProgress: (progress: { scanned: number; fixed: boolean }) => void;
}) {
  const counted = useScene(live && stop === SCAN, ROWS - 1, 1300, 380);
  const rescanned = useScene(live && stop === FIX, 1, 1900, 0);
  // Not live: one still picture with everything in it.
  const scanned = !live || stop > SCAN ? ROWS : stop === SCAN ? counted + 1 : 1;
  const fixed = live && (stop > FIX || (stop === FIX && rescanned > 0));
  useEffect(() => onProgress({ scanned, fixed }), [onProgress, scanned, fixed]);
  return (
    <WorkspaceDemo
      target={live ? steps[stop - 1]?.target : undefined}
      importing={live && stop === 1}
      imported={!live || stop >= SCAN}
      scanned={scanned}
      watching={!live || stop >= 4}
      rescanning={live && stop === FIX && !fixed}
      fixed={fixed}
      clean={live && stop > steps.length}
      onMeasure={onMeasure}
    />
  );
}

/** The whole site: the same project in Beacon, from import to verified. It
 *  plays once when it comes into view, then waits for a step to be picked. */
export function WorkspaceTour() {
  // 0 is the project before anything happens, 1…n the steps, DONE all clean.
  const [stop, setStop] = useState(0);
  // Not live: a still of the full project. That is what no script and
  // reduced motion get until a step is picked.
  const [picked, setPicked] = useState(false);
  const still = useStill();
  const [mounted, setMounted] = useState(false);
  const live = picked || (mounted && !still);
  const [auto, setAuto] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [seen, setSeen] = useState(false);
  const started = useRef(false);
  const [{ scanned, fixed }, setProgress] = useState({
    scanned: ROWS,
    fixed: false,
  });

  useEffect(() => setMounted(true), []);

  useEffect(() => {
    if (!seen || started.current || still) return;
    const timer = setTimeout(() => {
      started.current = true;
      setStop(1);
      setAuto(true);
      setPlaying(true);
    }, 1100);
    return () => clearTimeout(timer);
  }, [seen, still]);

  const pick = (step: number) => {
    started.current = true;
    setPicked(true);
    setStop(step);
    setAuto(false);
    setPlaying(false);
  };
  const toggle = () => {
    started.current = true;
    if (playing) return setPlaying(false);
    if (stop < 1 || stop >= DONE) setStop(1);
    setAuto(true);
    setPlaying(true);
  };
  const next = useCallback(() => {
    setStop((now) => now + 1);
    if (stop === steps.length) {
      setAuto(false);
      setPlaying(false);
    }
  }, [stop]);

  const status = () => {
    if (!live) return `${ROWS} pages`;
    if (stop === 0) return "1 page";
    if (stop === 1) return `${NEW_PAGES} selected`;
    if (stop === SCAN && scanned < ROWS)
      return (
        <>
          <span className="spinner" /> Scanning {scanned} of {ROWS}
        </>
      );
    if (stop === 4) return "Next scan Monday";
    if (stop === FIX && !fixed)
      return (
        <>
          <span className="spinner" /> Rescanning {FIX_ROW}
        </>
      );
    if (stop >= FIX)
      return (
        <>
          <SevDot impact="OK" />
          {stop === FIX ? `${FIX_ROW} is clean` : "All clean"}
        </>
      );
    return `${ROWS} pages scanned`;
  };

  return (
    <section id="how" className={styles.section} aria-labelledby="how-title">
      <TourStage
        name="Your project"
        url="northwind.app"
        side="start"
        status={status()}
        action={
          <Button
            size="sm"
            variant="secondary"
            className={styles.play}
            onClick={toggle}
          >
            {playing ? <Pause aria-hidden /> : <Play aria-hidden />}
            {playing ? "Pause" : "Play"}
            <span className="sr-only"> the walkthrough</span>
          </Button>
        }
        target={steps[stop - 1]?.target}
        onSeen={setSeen}
        picture={(onMeasure) => (
          <Scene
            stop={stop}
            live={live}
            onMeasure={onMeasure}
            onProgress={setProgress}
          />
        )}
      >
        <h2 id="how-title" className={styles.title}>
          One page down. Now the whole site.
        </h2>
        <ol className={styles.steps}>
          {steps.map((step, i) => {
            const on = stop === i + 1;
            return (
              <li key={step.target} data-on={on || undefined}>
                <h3>
                  <button
                    type="button"
                    aria-current={on ? "step" : undefined}
                    onClick={() => pick(i + 1)}
                  >
                    <span className={styles.number}>{i + 1}</span>
                    {step.title}
                  </button>
                </h3>
                <div className={styles.more}>
                  <p>{step.text}</p>
                </div>
                {on && auto && !still && (
                  <span
                    className={styles.progress}
                    data-paused={!playing || !seen}
                    style={{ "--dwell": `${step.dwell}ms` } as CSSProperties}
                    onAnimationEnd={next}
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </TourStage>
    </section>
  );
}
