"use client";

import { useSyncExternalStore } from "react";
import { MOTION_KEY as KEY } from "./motion-script";

/* The landing's animation switch. Off means: nothing moves and nothing holds
   the scroll. The choice is kept in this browser; a system that asks for
   reduced motion is always off. `data-motion="off"` on <html> is what the
   CSS reads. */
const QUERY = "(prefers-reduced-motion: reduce)";
const listeners = new Set<() => void>();
// For when storage is blocked: the choice lasts until the page is left.
let chosen: boolean | undefined;

function stored() {
  try {
    return localStorage.getItem(KEY) === "off";
  } catch {
    return false;
  }
}

/** True when the landing should hold still. */
export const isStill = () => matchMedia(QUERY).matches || (chosen ?? stored());

function apply() {
  if (isStill()) document.documentElement.dataset.motion = "off";
  else delete document.documentElement.dataset.motion;
  listeners.forEach((listener) => listener());
}

/** Applies at once, so the layout can be measured on the next line. */
export function setStill(off: boolean) {
  chosen = off;
  try {
    localStorage.setItem(KEY, off ? "off" : "on");
  } catch {
    // Storage is blocked: `chosen` still holds for this visit.
  }
  apply();
}

function subscribe(listener: () => void) {
  const query = matchMedia(QUERY);
  const onStorage = (event: StorageEvent) => {
    if (event.key !== KEY) return;
    chosen = undefined;
    apply();
  };
  if (!listeners.size) apply();
  listeners.add(listener);
  query.addEventListener("change", apply);
  addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    query.removeEventListener("change", apply);
    removeEventListener("storage", onStorage);
  };
}

export const useStill = () =>
  useSyncExternalStore(subscribe, isStill, () => false);
