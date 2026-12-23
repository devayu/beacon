"use client";

import { useId, useRef, useState } from "react";

type Point = { at: string; value: number | null };

const day = (at: string) =>
  new Intl.DateTimeFormat("en", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(at));

/** One line over time. Gaps stay gaps. The table underneath is for anyone who
 * can't use the picture. */
export function Trend({
  points,
  label,
  unit = "",
  max,
  height = 190,
}: {
  points: Point[];
  label: string;
  unit?: string;
  max?: number;
  height?: number;
}) {
  const [active, setActive] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const id = useId();
  const known = points.filter((point) => point.value !== null);
  if (!known.length)
    return <p className="panel-empty">Nothing to show yet. The line starts with your first scan.</p>;
  const top = max ?? niceTop(Math.max(...known.map((point) => point.value!)));
  const x = (index: number) => (points.length === 1 ? 50 : (index / (points.length - 1)) * 100);
  const y = (value: number) => 100 - (value / top) * 100;
  const segments: string[][] = [];
  let open = false;
  points.forEach((point, index) => {
    if (point.value === null) {
      open = false;
      return;
    }
    if (!open) segments.push([]);
    open = true;
    segments.at(-1)!.push(`${x(index)},${y(point.value)}`);
  });
  const last = points.findLastIndex((point) => point.value !== null);
  const shown = active ?? last;
  const current = points[shown]!;

  function point(clientX: number) {
    const box = plot.current!.getBoundingClientRect();
    const index = Math.round(((clientX - box.left) / box.width) * (points.length - 1));
    setActive(Math.max(0, Math.min(points.length - 1, index)));
  }

  return (
    <figure className="trend" aria-labelledby={id}>
      <figcaption id={id} className="sr-only">
        {label}
      </figcaption>
      <div className="trend-body" style={{ height }} aria-hidden>
        <div className="trend-axis mono">
          {[top, top / 2, 0].map((value) => (
            <span key={value} style={{ top: `${y(value)}%` }}>
              {Math.round(value)}
              {unit}
            </span>
          ))}
        </div>
        <div
          ref={plot}
          className="trend-plot"
          onPointerMove={(event) => point(event.clientX)}
          onPointerLeave={() => setActive(null)}
        >
          {[0, 50, 100].map((at) => (
            <i key={at} className="trend-grid" style={{ top: `${at}%` }} />
          ))}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            {segments.map((segment) => (
              <polyline key={segment[0]} points={segment.join(" ")} vectorEffect="non-scaling-stroke" />
            ))}
          </svg>
          {active !== null && <i className="trend-cross" style={{ left: `${x(active)}%` }} />}
          {current.value !== null && (
            <i className="trend-dot" style={{ left: `${x(shown)}%`, top: `${y(current.value)}%` }} />
          )}
          {active !== null && (
            <span
              className="trend-tip"
              style={{ left: `${x(active)}%`, translate: x(active) > 70 ? "-100% 0" : x(active) < 30 ? "0 0" : "-50% 0" }}
            >
              <b>{current.value === null ? "No data" : `${current.value}${unit}`}</b> {day(current.at)}
            </span>
          )}
        </div>
      </div>
      <div className="trend-dates" aria-hidden>
        <span>{day(points[0]!.at)}</span>
        <span>{day(points.at(-1)!.at)}</span>
      </div>
      <details className="chart-table">
        <summary>Show as a table</summary>
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Date</th>
              <th scope="col">{label}</th>
            </tr>
          </thead>
          <tbody>
            {points.map((item) => (
              <tr key={item.at}>
                <td>{day(item.at)}</td>
                <td>{item.value === null ? "No data" : item.value + unit}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function niceTop(value: number) {
  if (value <= 4) return 4;
  const size = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 4, 5, 10].map((step) => step * size).find((step) => step >= value)!;
}

/** Two counts per period, side by side: what appeared and what was fixed. */
export function PairBars({
  rows,
  names,
}: {
  rows: { at: string; a: number; b: number }[];
  names: [string, string];
}) {
  const top = Math.max(1, ...rows.flatMap((row) => [row.a, row.b]));
  return (
    <figure className="pairs">
      <figcaption className="pairs-key">
        <span>
          <i data-series="a" /> {names[0]}
        </span>
        <span>
          <i data-series="b" /> {names[1]}
        </span>
      </figcaption>
      <div className="pairs-plot" role="list" aria-label={`${names[0]} and ${names[1]} over time`}>
        {rows.map((row) => {
          const text = `From ${day(row.at)}: ${row.a} ${names[0].toLowerCase()}, ${row.b} ${names[1].toLowerCase()}`;
          return (
            <div key={row.at} role="listitem" aria-label={text} title={text} className="pair">
              <span>
                <i data-series="a" style={{ minHeight: row.a ? 2 : 0, height: `${(row.a / top) * 100}%` }} />
                <i data-series="b" style={{ minHeight: row.b ? 2 : 0, height: `${(row.b / top) * 100}%` }} />
              </span>
              <small>{day(row.at)}</small>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
