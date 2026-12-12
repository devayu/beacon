"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export function ThemeToggle({ rail = false }: { rail?: boolean }) {
  const { setTheme } = useTheme();

  function switchTheme() {
    setTheme(
      document.documentElement.classList.contains("light") ? "dark" : "light",
    );
  }

  return (
    <button
      type="button"
      className={rail ? "ws-rail-btn mt-auto" : "icon-action"}
      onClick={switchTheme}
    >
      <Sun className="hidden dark:block" aria-hidden />
      <Moon className="dark:hidden" aria-hidden />
      <span className={rail ? undefined : "sr-only"}>
        <span className="sr-only">Switch to </span>
        <span className="hidden dark:inline">Light</span>
        <span className="dark:hidden">Dark</span>
        <span className="sr-only"> mode</span>
      </span>
    </button>
  );
}
