"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from "lucide-react";
import type { StepAction } from "@beacon/core";
import type { RunProgress } from "@/app/dal/journeys";
import { ReededGlass, SevDot } from "@/components/lens";
import { Button } from "@/components/ui/button";

type ReplayStep = {
  id: string;
  name: string;
  action: StepAction;
  capture?: { full: string | null; thumbnail: string | null; url: string };
  findings?: React.ReactNode;
  score?: React.ReactNode;
};
type Frame = RunProgress["frames"][number];

const src = (frame: Frame) => "/api/journeys/frames/" + frame.id;
const pct = (value: number, of: number) => `${(value / of) * 100}%`;

/** Shows a run as it happens, then plays it back. Both walk the same frames:
 * a live run just doesn't have all of them yet. */
export function JourneyReplay({ id, steps, progress }: { id: string; steps: ReplayStep[]; progress: RunProgress }) {
  const router = useRouter();
  const [live, setLive] = useState<RunProgress | null>(null);
  const { running, log, frames } = live ?? progress;
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(progress.running);

  const [follow] = useState(progress.running);
  useEffect(() => {
    if (!follow) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch("/api/journeys/runs/" + id, { signal: abort.signal, cache: "no-store" });
        // Signed out, or the journey was deleted. The page says so itself.
        if (response.status === 404) return router.refresh();
        if (response.ok) {
          const next: RunProgress = await response.json();
          if (abort.signal.aborted) return;
          setLive(next);
          if (!next.running) return router.refresh();
        }
      } catch {
        if (abort.signal.aborted) return;
      }
      timer = setTimeout(poll, 1000);
    }
    poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [follow, id, router]);

  const stage = useRef<HTMLDivElement>(null);
  function reveal() {
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    stage.current?.scrollIntoView({ block: "nearest", behavior: calm ? "instant" : "smooth" });
  }
  useEffect(() => {
    if (follow) reveal();
  }, [follow]);

  const last = frames.length - 1;
  const atEnd = index >= last;
  const frame = frames[index];
  const isScan = !!frame && steps[frame.position]?.action === "scan";
  useEffect(() => {
    if (!playing || (atEnd && running)) return;
    const timer = setTimeout(
      () => (atEnd ? setPlaying(false) : setIndex(index + 1)),
      isScan ? 2000 : running ? 700 : 1300,
    );
    return () => clearTimeout(timer);
  }, [playing, atEnd, running, index, isScan]);

  // The page shows for a moment before the glass comes down on it.
  const [glassAt, setGlassAt] = useState(-1);
  useEffect(() => {
    if (!playing || !isScan) return;
    const timer = setTimeout(() => setGlassAt(index), 500);
    return () => {
      clearTimeout(timer);
      setGlassAt(-1);
    };
  }, [playing, isScan, index]);
  const scanning = playing && isScan && glassAt === index;

  const states = new Map(log.map((item) => [item.id, item]));
  // Beacon is on the first step it hasn't logged.
  const now = running ? log.length : -1;
  const shown = frame?.position ?? (running ? now : -1);
  const failed = !!frame && !frame.before && states.get(steps[frame.position]?.id ?? "")?.state === "failed";

  function show(next: number) {
    setPlaying(false);
    setIndex(Math.max(0, Math.min(last, next)));
  }

  return (
    <>
      {(running || frames.length > 0) && (
        <div className="replay" ref={stage}>
          <div className="replay-stage canvas-texture">
            {frame ? (
              <div className="replay-frame" style={{ "--ratio": frame.width / frame.height } as React.CSSProperties}>
                {frames.slice(Math.max(0, index - 1), index + 2).map((item) => (
                  // eslint-disable-next-line @next/next/no-img-element -- authenticated capture
                  <img
                    key={item.id}
                    src={src(item)}
                    alt={item === frame ? `Step ${item.position + 1}${item.before ? ", just before the click" : ""}: ${steps[item.position]?.name}` : ""}
                    data-shown={frames.indexOf(item) <= index}
                  />
                ))}
                {frame.box && (
                  <span
                    key={frame.id}
                    aria-hidden
                    className="replay-mark"
                    data-click={frame.before}
                    data-sev={failed ? "CRITICAL" : undefined}
                    style={{ left: pct(frame.box.x, frame.width), top: pct(frame.box.y, frame.height), width: pct(frame.box.w, frame.width), height: pct(frame.box.h, frame.height) }}
                  />
                )}
                <ReededGlass state={scanning ? "scan" : "off"} flutes={28} />
              </div>
            ) : (
              <div className="replay-empty">
                <h3>{log.length || progress.log.length ? "Opening the page…" : "Getting ready…"}</h3>
                <p>Each step shows here as Beacon takes it.</p>
                <ReededGlass state="load" flutes={28} className="reeded-under" />
              </div>
            )}
          </div>
          <div className="replay-bar">
            <Button
              variant="secondary"
              className="min-w-[104px]"
              disabled={!frames.length || (running && atEnd)}
              onClick={() => {
                if (atEnd && !playing) setIndex(0);
                setPlaying(!playing);
              }}
            >
              {running && atEnd ? <span className="spinner" /> : playing ? <Pause /> : atEnd && last > 0 ? <RotateCcw /> : <Play />}
              {running && atEnd ? "Live" : playing ? "Pause" : atEnd && last > 0 ? "Replay" : "Play"}
            </Button>
            <button type="button" className="icon-action" aria-label="Previous picture" disabled={index <= 0} onClick={() => show(index - 1)}><ChevronLeft /></button>
            <button type="button" className="icon-action" aria-label="Next picture" disabled={atEnd} onClick={() => show(index + 1)}><ChevronRight /></button>
            <input
              type="range"
              aria-label="Position in the run"
              aria-valuetext={shown >= 0 ? `Step ${shown + 1} of ${steps.length}` : undefined}
              min={0}
              max={Math.max(last, 1)}
              value={Math.max(0, Math.min(index, last))}
              disabled={last < 1}
              onChange={(event) => show(Number(event.target.value))}
            />
            <p role={running ? "status" : undefined}>
              {scanning ? "Scanning… " : ""}
              <b>{steps[shown]?.name}</b> <span className="mono">{shown >= 0 && `${shown + 1}/${steps.length}`}</span>
            </p>
          </div>
        </div>
      )}
      <ol className="journey-steps">
        {steps.map((step, position) => {
          const entry = states.get(step.id);
          const own = frames.findIndex((item) => item.position === position);
          const picture = frames[own];
          return (
            <li key={step.id} data-state={entry?.state ?? (position === now ? "now" : "waiting")} aria-current={shown === position && frames.length > 0 ? "step" : undefined}>
              <span className="mono">{position + 1}</span>
              {picture ? (
                <button type="button" className="journey-shot well" aria-label={`Show step ${position + 1} above`} onClick={() => {
                  show(own);
                  reveal();
                }}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- authenticated capture */}
                  <img src={src(picture)} alt="" loading="lazy" />
                </button>
              ) : step.capture?.thumbnail ? (
                <a href={step.capture.full!} target="_blank" rel="noreferrer" className="journey-shot well" aria-label={`Open the capture of step ${position + 1}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element -- authenticated capture */}
                  <img src={step.capture.thumbnail} alt="" loading="lazy" />
                </a>
              ) : (
                <span aria-hidden />
              )}
              <div className="min-w-0">
                <b>{step.name}</b>
                <small>
                  {entry?.state === "failed"
                    ? (entry.error ?? "This step failed.")
                    : entry?.state === "skipped"
                      ? (entry.error ?? "Skipped, its condition wasn’t met.")
                      : entry
                        ? (step.capture?.url ?? entry.url)
                        : position === now
                          ? step.action === "scan" ? "Scanning…" : "Working…"
                          : running ? "Waiting" : "Not reached"}
                </small>
                {picture && step.capture?.full && (
                  <small><a href={step.capture.full} target="_blank" rel="noreferrer" className="hover:underline">Open the full capture</a></small>
                )}
                {step.findings}
              </div>
              <span className="journey-score">
                {step.score || (entry?.state === "failed" ? <SevDot impact="CRITICAL" /> : null)}
              </span>
            </li>
          );
        })}
      </ol>
    </>
  );
}
