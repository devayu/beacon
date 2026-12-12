"use client";
import { useId } from "react";
import { motion, useReducedMotion } from "motion/react";
import { easeOut } from "@/lib/motion";

/** Two to four mutually exclusive views with a sliding selection pill. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const id = useId();
  const reduced = useReducedMotion();
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.value === value && (
            <motion.span
              aria-hidden
              className="segmented-pill"
              layoutId={id}
              transition={{ duration: reduced ? 0 : 0.2, ease: easeOut }}
            />
          )}
          {o.label}
        </button>
      ))}
    </div>
  );
}
