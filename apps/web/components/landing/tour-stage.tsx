"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { ChevronRight, Globe2, ScanLine } from "lucide-react";
import type { PageBox } from "./page-box";
import styles from "./tour.module.css";

type Size = { w: number; h: number };

/** Where the camera sits to bring one part to the middle of the view. It
 *  never pulls the picture further in than `edge`, so the view stays full. */
function frame(view: Size, page: PageBox, key: string) {
  const r = page.rects[key];
  if (!r || !page.w || !view.w) return null;
  const small = view.w < 600;
  const z = Math.min(
    small ? 2.3 : 1.9,
    Math.max(1.06, Math.min((0.86 * view.w) / r.w, (0.5 * view.h) / r.h)),
  );
  const edge = small ? 14 : 36;
  const axis = (v: number, p: number, center: number) => {
    const base = (v - p) / 2;
    const size = p * z;
    if (size <= v - edge * 2) return (v - size) / 2 - base;
    const at = v / 2 - center * z;
    return Math.min(edge, Math.max(v - edge - size, at)) - base;
  };
  return {
    x: axis(view.w, page.w, r.x + r.w / 2),
    y: axis(view.h, page.h, r.y + r.h / 2),
    z,
  };
}

/** The frame every tour shares: a toolbar, a picture of the product behind a
 *  camera, and the words beside it. The camera follows `target`, the picture's
 *  `data-k` part, or shows the whole picture when there is none. */
export function TourStage({
  name,
  url,
  side = "end",
  status,
  action,
  target,
  onSeen,
  picture,
  children,
}: {
  name: string;
  url: string;
  /** Which side the words sit on. */
  side?: "start" | "end";
  status: ReactNode;
  action?: ReactNode;
  target?: string;
  /** Told when the picture enters the middle of the window, and when it
   *  leaves. Must be stable. */
  onSeen?: (seen: boolean) => void;
  picture: (onMeasure: (box: PageBox) => void) => ReactNode;
  children: ReactNode;
}) {
  const [view, setView] = useState<Size>({ w: 0, h: 0 });
  const [page, setPage] = useState<PageBox | null>(null);
  const canvas = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setView({ w: el.clientWidth, h: el.clientHeight }),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    if (!el || !onSeen) return;
    const io = new IntersectionObserver(
      ([entry]) => onSeen(!!entry?.isIntersecting),
      { rootMargin: "-25% 0px -45% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [onSeen]);

  const camera = useMemo(
    () => (page && target ? frame(view, page, target) : null),
    [view, page, target],
  );

  return (
    <div className={`${styles.stage} surface`}>
      <div className={styles.toolbar}>
        <span className={styles.name}>
          <ScanLine size={18} aria-hidden />
          {name}
        </span>
        <ChevronRight className={styles.separator} size={15} aria-hidden />
        <span className={styles.url}>
          <Globe2 size={15} aria-hidden />
          {url}
        </span>
        <span className={styles.status}>{status}</span>
        {action}
      </div>
      <div className={styles.body} data-side={side}>
        <div className={`${styles.view} canvas-texture`} ref={canvas}>
          <div
            className={styles.camera}
            data-near={camera ? "" : undefined}
            style={
              camera
                ? ({
                    transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.z})`,
                    "--z": camera.z,
                  } as CSSProperties)
                : undefined
            }
          >
            {picture(setPage)}
          </div>
        </div>
        <div className={styles.panel}>{children}</div>
      </div>
    </div>
  );
}
