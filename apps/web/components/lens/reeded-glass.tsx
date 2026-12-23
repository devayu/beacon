"use client";
import { useState } from "react";

/** What the glass is doing:
 *  - `scan`: reeded glass over a capture while Beacon looks at it again.
 *  - `frost`: a lighter pane over a page whose scanning is on hold.
 *  - `load`: glass with light moving behind it, standing in for content
 *    that hasn't arrived yet.
 *  - `off`: clears the way the content arrives. */
export type GlassState = "scan" | "frost" | "load" | "off";

/** Beacon's one material: decorative, so it's hidden from assistive tech.
 *  Say what's happening in text next to it. Fills its positioned parent. */
export function ReededGlass({
  state,
  flutes = 12,
  direction = "down",
  className,
}: {
  state: GlassState;
  flutes?: number;
  /** The way the content arrives: `down` for pages and panels, `right`
   *  for a line of text. The glass clears this way. */
  direction?: "down" | "right";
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
      data-direction={direction}
      style={{ "--flutes": flutes } as React.CSSProperties}
      aria-hidden="true"
    >
      {Array.from({ length: flutes }, (_, i) => (
        <i
          key={i}
          style={
            {
              "--i": i,
              // Each flute bends the light by a different amount.
              "--bend": ((i * 7) % 5) - 2,
            } as React.CSSProperties
          }
        />
      ))}
    </span>
  );
}
