"use client";

import { Printer } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

/** Paper is white, so print in the light theme and switch back after. */
export function PrintButton() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    const root = document.documentElement;
    let before: string[] | null = null;
    const light = () => {
      before = [root.className, root.style.colorScheme];
      root.classList.remove("dark");
      root.classList.add("light");
      root.style.colorScheme = "light";
    };
    const restore = () => {
      if (before) [root.className, root.style.colorScheme] = before as [string, string];
      before = null;
    };
    window.addEventListener("beforeprint", light);
    window.addEventListener("afterprint", restore);
    return () => {
      restore();
      window.removeEventListener("beforeprint", light);
      window.removeEventListener("afterprint", restore);
    };
  }, [resolvedTheme]);
  return <Button variant="secondary" onClick={() => window.print()}><Printer /> Print or save as PDF</Button>;
}
