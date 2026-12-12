export const easeOut = [0.22, 0.8, 0.24, 1] as const;

// CSS optimization can rewrite 280ms as .28s. Motion expects seconds.
export function motionTiming(speed: "panel" | "fast" | "move" | "press") {
  const tokens = getComputedStyle(document.documentElement);
  const value = tokens.getPropertyValue(`--dur-${speed}`).trim();
  return {
    duration: parseFloat(value) / (value.endsWith("ms") ? 1000 : 1),
    ease: easeOut,
  };
}
