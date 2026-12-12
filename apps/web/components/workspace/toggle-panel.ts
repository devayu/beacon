import { animateView } from "motion";
import { flushSync } from "react-dom";
import { motionTiming } from "@/lib/motion";

// Snapshot each part at its actual size. The toolbar follows the right edge,
// the capture stays centered, and the outgoing panel loses focus immediately.
export function toggleFindings(update: () => void) {
  if (
    !document.startViewTransition ||
    matchMedia("(prefers-reduced-motion: reduce)").matches
  ) {
    update();
    return;
  }
  animateView(() => flushSync(update), motionTiming("panel"))
    .add(".lens-canvas")
    .crop(false)
    .class("report-canvas")
    .add(".lc-view")
    .crop(false)
    .class("report-capture")
    .add(".lc-shot")
    .crop(false)
    .add(".lc-actions, .lc-tools")
    .add(".lens-drawer:not([hidden])")
    .class("findings-panel");
}
