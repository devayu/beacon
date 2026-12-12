"use client";
import { useLayoutEffect, useRef, useState } from "react";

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
  const ref = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ left: number; width: number }>();
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el) setPill({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value]);
  return (
    <div className="segmented" role="group" aria-label={label} ref={ref}>
      {pill && <span className="segmented-pill" style={pill} />}
      {options.map((o) => (
        <button
          type="button"
          key={o.value}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
