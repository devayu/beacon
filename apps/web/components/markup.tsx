"use client";
import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import styles from "./markup.module.css";

export function Markup({
  html,
  addedLine,
  label = "HTML",
}: {
  html: string;
  addedLine?: number;
  label?: string;
}) {
  const [status, setStatus] = useState("Copy");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  async function copy() {
    try {
      await navigator.clipboard.writeText(html);
      setStatus("Copied");
    } catch {
      setStatus("Select and copy manually");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus("Copy"), 2400);
  }
  return (
    <div className={styles.markup}>
      <div className={styles.head}>
        {label}
        <button
          type="button"
          data-copied={status === "Copied"}
          onClick={copy}
          aria-live="polite"
        >
          {status === "Copied" ? <Check size={14} /> : <Copy size={14} />}
          {status}
        </button>
      </div>
      <pre>
        <code>
          {html.split("\n").map((line, i) => (
            <span className={styles.line} key={i}>
              <span aria-hidden="true">{i + 1}</span>
              <span>
                <span className={addedLine === i ? styles.added : undefined}>
                  {line
                    .split(/(<\/?[\w-]+|"[^"]*"|'[^']*'|\/?>)/g)
                    .map((token, j) =>
                      j % 2 ? (
                        <span
                          key={j}
                          className={
                            /^['"]/.test(token) ? styles.value : styles.tag
                          }
                        >
                          {token}
                        </span>
                      ) : (
                        token
                      ),
                    )}
                </span>
              </span>
              {"\n"}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}
