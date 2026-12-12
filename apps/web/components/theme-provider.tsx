"use client";

import * as React from "react";
import { ThemeProvider as NextThemesProvider, useTheme } from "next-themes";
import { animate } from "motion";
import { motionTiming } from "@/lib/motion";

// One non-interactive color layer, independent of the page and its images.
// Theme persistence stays synchronous even if the user reloads mid-fade.
function ThemeFade() {
  const { resolvedTheme } = useTheme();
  const previous = React.useRef(resolvedTheme);
  const layer = React.useRef<HTMLDivElement>(null);

  React.useLayoutEffect(() => {
    const from = previous.current;
    previous.current = resolvedTheme;
    const node = layer.current;
    if (
      !node ||
      !from ||
      from === resolvedTheme ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;

    // next-themes applies the new palette in a passive effect.
    node.style.backgroundColor = getComputedStyle(
      document.documentElement,
    ).backgroundColor;
    const fade = animate(node, { opacity: [0.78, 0] }, motionTiming("panel"));
    return () => {
      fade.cancel();
      node.style.removeProperty("opacity");
    };
  }, [resolvedTheme]);

  return <div ref={layer} aria-hidden="true" className="theme-fade" />;
}

export function ThemeProvider({
  children,
  ...props
}: React.ComponentProps<typeof NextThemesProvider>) {
  return (
    <NextThemesProvider {...props}>
      {children}
      <ThemeFade />
    </NextThemesProvider>
  );
}
