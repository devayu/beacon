"use client";

import { useState } from "react";

type Box = { x: number; y: number; w: number; h: number; pw: number; ph: number };

/** The element cut out of the full-page capture, with some of its surroundings. */
export function ElementCrop({ src, box, alt, sev }: { src: string; box: Box; alt: string; sev?: string }) {
  const [broken, setBroken] = useState(false);
  if (broken || box.w <= 0 || box.h <= 0) return null;
  const width = Math.min(box.pw, Math.max(box.w + 80, 420));
  const height = Math.min(box.ph, Math.max(box.h + 60, 150), width);
  const left = Math.min(Math.max(0, box.x + box.w / 2 - width / 2), box.pw - width);
  const top = Math.min(Math.max(0, box.y + box.h / 2 - height / 2), box.ph - height);
  const pct = (value: number, of: number) => `${(value / of) * 100}%`;
  return (
    <div className="element-crop well" style={{ aspectRatio: `${width} / ${height}` }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- authenticated capture */}
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setBroken(true)}
        style={{ width: pct(box.pw, width), left: `-${pct(left, width)}`, top: `-${pct(top, height)}` }}
      />
      <span
        className="crop-mark"
        data-sev={sev}
        style={{ left: pct(box.x - left, width), top: pct(box.y - top, height), width: pct(box.w, width), height: pct(box.h, height) }}
      />
    </div>
  );
}
