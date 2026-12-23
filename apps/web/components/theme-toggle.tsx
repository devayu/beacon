"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";

export function useSwitchTheme() {
  const { setTheme } = useTheme();
  return () =>
    setTheme(
      document.documentElement.classList.contains("light") ? "dark" : "light",
    );
}

export function ThemeToggle() {
  const switchTheme = useSwitchTheme();

  return (
    <button
      type="button"
      className="icon-action"
      title="Switch theme"
      onClick={switchTheme}
    >
      <Sun className="hidden dark:block" aria-hidden />
      <Moon className="dark:hidden" aria-hidden />
      <span className="sr-only">
        Switch to{" "}
        <span className="hidden dark:inline">Light</span>
        <span className="dark:hidden">Dark</span>
        {" "}mode
      </span>
    </button>
  );
}
