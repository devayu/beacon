"use client";
import { useState } from "react";

/** What the glass is doing:
 *  - `scan`: reeded glass over a capture while Beacon looks at it again.
 *  - `load`: the same glass standing in for content that hasn't arrived.
 *  - `frost`: a lighter, still pane over a page whose scanning is on hold.
 *  - `off`: clears top to bottom, the way a page arrives. */
export type GlassState = "scan" | "frost" | "load" | "off";

/** Beacon's one material: a single pane, never separate strips. Decorative,
 *  so it's hidden from assistive tech: say what's happening in text next to
 *  it. Fills its positioned parent. */
export function ReededGlass({
  state,
  flutes = 12,
  className,
}: {
  state: GlassState;
  /** Reeds across the pane. */
  flutes?: number;
  className?: string;
}) {
  // Keep the last material while clearing, so the glass fades as itself.
  const [material, setMaterial] = useState(state === "off" ? "scan" : state);
  if (state !== "off" && state !== material) setMaterial(state);
  return (
    <span
      className={className ? `reeded ${className}` : "reeded"}
      data-material={material}
      data-shown={state !== "off"}
      style={{ "--flutes": flutes } as React.CSSProperties}
      aria-hidden="true"
    />
  );
}
