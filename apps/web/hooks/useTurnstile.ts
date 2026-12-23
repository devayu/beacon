"use client";

import { useCallback, useEffect, useRef } from "react";

type Turnstile = {
  render: (element: HTMLElement, options: Record<string, unknown>) => string;
  execute: (id: string) => void;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

const src =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let script: Promise<void> | undefined;

function load() {
  script ??= new Promise<void>((resolve, reject) => {
    const element = document.createElement("script");
    element.src = src;
    element.async = true;
    element.onload = () => resolve();
    element.onerror = () => {
      script = undefined;
      element.remove();
      reject(new Error("Turnstile unavailable"));
    };
    document.head.append(element);
  });
  return script;
}

/** Cloudflare's bot check. Most people see nothing: it only shows a checkbox
 * when it isn't sure. Loads on first use of the form, not with the page. */
export function useTurnstile(siteKey?: string) {
  const box = useRef<HTMLDivElement>(null);
  const widget = useRef<string>(undefined);
  const settle = useRef<{ done: (token: string) => void; fail: () => void }>(
    undefined,
  );

  useEffect(
    () => () => {
      if (widget.current) window.turnstile?.remove(widget.current);
      widget.current = undefined;
    },
    [],
  );

  const prepare = useCallback(() => {
    if (siteKey) load().catch(() => undefined);
  }, [siteKey]);

  const getToken = useCallback(async () => {
    if (!siteKey) return undefined;
    await load();
    const { turnstile } = window;
    if (!turnstile || !box.current) throw new Error("Turnstile unavailable");
    return new Promise<string>((resolve, reject) => {
      const fail = () => reject(new Error("Turnstile failed"));
      settle.current = { done: resolve, fail };
      if (widget.current) turnstile.reset(widget.current);
      else
        widget.current = turnstile.render(box.current!, {
          sitekey: siteKey,
          appearance: "interaction-only",
          execution: "execute",
          theme: document.documentElement.classList.contains("light")
            ? "light"
            : "dark",
          callback: (token: string) => settle.current?.done(token),
          "error-callback": () => settle.current?.fail(),
          "timeout-callback": () => settle.current?.fail(),
        });
      turnstile.execute(widget.current);
    });
  }, [siteKey]);

  return { box, prepare, getToken };
}
