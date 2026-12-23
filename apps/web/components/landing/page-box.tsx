"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Impact } from "@/lib/issues";

export type Rect = { x: number; y: number; w: number; h: number };
/** A picture's size, and where the parts marked `data-k` sit in it. All
 *  unscaled, so they hold while a camera zooms the picture. */
export type PageBox = { w: number; h: number; rects: Record<string, Rect> };

/** Measures every `data-k` part of a picture, again whenever it resizes.
 *  `onMeasure` must be stable (a state setter). */
export function useBoxes(onMeasure?: (box: PageBox) => void) {
  const root = useRef<HTMLDivElement>(null);
  const [rects, setRects] = useState<Record<string, Rect>>({});
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const o = el.getBoundingClientRect();
      const s = o.width / el.offsetWidth || 1;
      const next: Record<string, Rect> = {};
      el.querySelectorAll<HTMLElement>("[data-k]").forEach((n) => {
        const r = n.getBoundingClientRect();
        next[n.dataset.k!] = {
          x: (r.left - o.left) / s,
          y: (r.top - o.top) / s,
          w: r.width / s,
          h: r.height / s,
        };
      });
      setRects(next);
      onMeasure?.({ w: el.offsetWidth, h: el.offsetHeight, rects: next });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll("[data-k]").forEach((node) => ro.observe(node));
    return () => ro.disconnect();
  }, [onMeasure]);
  return { root, rects };
}

/** The ring's distance from its part, the same at any zoom. */
const gap = "6px / var(--z, 1)";

/** The light on one part of a picture. With nothing to light it waits around
 *  the whole picture, so the first one closes in instead of popping up.
 *  Without a severity it is drawn in ink. */
export function Spotlight({ rect, sev }: { rect?: Rect; sev?: Impact }) {
  return (
    <span
      className="lens-spot"
      data-sev={sev}
      style={
        {
          ...(sev ? {} : { "--c": "var(--ink)" }),
          ...(rect
            ? {
                left: `calc(${rect.x}px - ${gap})`,
                top: `calc(${rect.y}px - ${gap})`,
                width: `calc(${rect.w}px + 2 * ${gap})`,
                height: `calc(${rect.h}px + 2 * ${gap})`,
              }
            : {
                left: -12,
                top: -12,
                width: "calc(100% + 24px)",
                height: "calc(100% + 24px)",
                opacity: 0,
              }),
        } as CSSProperties
      }
    />
  );
}
