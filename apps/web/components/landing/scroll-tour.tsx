"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { Impact } from "@/lib/issues";
import { Check, Zap, ZapOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isStill, setStill, useStill } from "./motion-setting";
import type { PageBox } from "./page-box";
import { TourStage } from "./tour-stage";
import styles from "./tour.module.css";

export type TourStop = {
  key: string;
  /** The `data-k` part of the picture this stop is about. */
  target: string;
  /** Names the stop's button in the number rail. */
  label: string;
  /** Colours the stop's number. */
  sev: Impact;
  /** What the stop is, beside its number. */
  kicker: ReactNode;
  title: string;
  text: string;
  code?: ReactNode;
};

export type TourState = {
  /** 0 is the whole picture, 1…n the stops, n + 1 the whole picture again. */
  stop: number;
  goTo: (stop: number) => void;
};

/** A picture of the product that grows into the screen as it scrolls in,
 *  stays put, and is walked through one stop at a time. */
export function ScrollTour({
  id,
  name,
  url,
  opening,
  stops,
  closing,
  status,
  onEnter,
  children,
}: {
  id: string;
  name: string;
  url: string;
  opening: { title: string; text: string };
  stops: TourStop[];
  closing: { title: string; text: string };
  status: (tour: TourState) => ReactNode;
  /** Runs once, as the picture first comes into view. Must be stable. */
  onEnter?: () => void;
  children: (
    tour: TourState & { onMeasure: (box: PageBox) => void },
  ) => ReactNode;
}) {
  const total = stops.length + 2;
  const last = total - 1;
  const [stop, setStop] = useState(0);
  // Animations off: an ordinary section, where the numbers pick the stop.
  const still = useStill();
  const track = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const entered = useRef(false);

  const onSeen = useCallback(
    (seen: boolean) => {
      if (!seen || entered.current) return;
      entered.current = true;
      onEnter?.();
    },
    [onEnter],
  );

  /** How far the page can scroll while the tour is pinned, and how far it
   *  has. No room when the layout doesn't pin (short windows). */
  const travel = useCallback(() => {
    const el = track.current;
    const inner = pin.current;
    if (!el || !inner) return { room: 0, done: 0 };
    const top = parseFloat(getComputedStyle(inner).top) || 0;
    return {
      room: el.offsetHeight - inner.offsetHeight,
      done: top - el.getBoundingClientRect().top,
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      if (isStill()) return;
      const { room, done } = travel();
      const pins = room >= 100;
      setStop(
        pins
          ? Math.min(last, Math.max(0, Math.floor((done / room) * total)))
          : 0,
      );
    };
    const queue = () => {
      raf ||= requestAnimationFrame(update);
    };
    queue();
    addEventListener("scroll", queue, { passive: true });
    addEventListener("resize", queue);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("scroll", queue);
      removeEventListener("resize", queue);
    };
  }, [travel, last, total, still]);

  // The tour is pinned, so the jump itself can't be seen: only the camera
  // moves, straight to the stop.
  const goTo = useCallback(
    (index: number) => {
      if (isStill()) return setStop(index);
      const { room, done } = travel();
      if (room < 100) return;
      scrollTo({
        top: scrollY - done + ((index + 0.5) / total) * room,
        behavior: "instant",
      });
    },
    [travel, total],
  );

  const toggleMotion = () => {
    // Past its start the section changes height under the reader, so keep
    // them at the same stop.
    const inside = travel().done > -40;
    const off = !still;
    setStill(off);
    if (!inside) return;
    if (off) scrollTo({ top: scrollY - travel().done, behavior: "instant" });
    else goTo(stop);
  };

  const place = (index: number) =>
    index === stop ? "now" : index < stop ? "past" : "next";

  return (
    <section
      id={id}
      ref={track}
      className={styles.track}
      style={{ "--stops": total } as CSSProperties}
      aria-labelledby={`${id}-title`}
    >
      <div className={styles.pinned} ref={pin}>
        <TourStage
          name={name}
          url={url}
          status={status({ stop, goTo })}
          action={
            <Button
              size="sm"
              variant="secondary"
              className={styles.motion}
              onClick={toggleMotion}
            >
              {still ? <Zap aria-hidden /> : <ZapOff aria-hidden />}
              {still ? "Turn on animations" : "Turn off animations"}
            </Button>
          }
          target={stops[stop - 1]?.target}
          onSeen={onSeen}
          picture={(onMeasure) => children({ stop, goTo, onMeasure })}
        >
          <div className={styles.cards}>
            <div className={styles.card} data-place={place(0)}>
              <h2 id={`${id}-title`}>{opening.title}</h2>
              <p>{opening.text}</p>
            </div>
            <ol>
              {stops.map((s, i) => (
                <li
                  key={s.key}
                  className={styles.card}
                  data-place={place(i + 1)}
                >
                  <p className={styles.kicker}>
                    <span className={styles.number} data-sev={s.sev}>
                      {i + 1}
                    </span>
                    {s.kicker}
                  </p>
                  <h3>{s.title}</h3>
                  <p>{s.text}</p>
                  {s.code && <code className="well">{s.code}</code>}
                </li>
              ))}
            </ol>
            <div className={styles.card} data-place={place(last)}>
              <h3>{closing.title}</h3>
              <p>{closing.text}</p>
            </div>
          </div>
          <nav className={styles.rail} aria-label={`${name}, step by step`}>
            {stops.map((s, i) => (
              <button
                key={s.key}
                type="button"
                data-sev={stop === last ? "OK" : s.sev}
                data-on={stop === last || i + 1 === stop || undefined}
                aria-current={i + 1 === stop ? "true" : undefined}
                aria-label={`${i + 1}. ${s.label}`}
                onClick={() => goTo(i + 1)}
              >
                <span>{i + 1}</span>
              </button>
            ))}
            {still && (
              <button
                type="button"
                data-sev="OK"
                data-on={stop === last || undefined}
                aria-current={stop === last ? "true" : undefined}
                aria-label="All fixed"
                onClick={() => goTo(last)}
              >
                <span>
                  <Check size={14} strokeWidth={3} aria-hidden />
                </span>
              </button>
            )}
          </nav>
        </TourStage>
      </div>
    </section>
  );
}
