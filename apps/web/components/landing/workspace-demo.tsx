"use client";

import { Check, Globe2, Layers, Plus, RotateCw } from "lucide-react";
import { LensMark, ReededGlass, SevDot } from "@/components/lens";
import { impactNames, impacts, type Impact } from "@/lib/issues";
import { Spotlight, useBoxes, type PageBox } from "./page-box";
import styles from "./workspace-demo.module.css";

type Counts = Partial<Record<Impact, number>>;

/** The made-up Northwind site. /signup was fixed in the tour before this. */
const pages: { path: string; look: string; counts: Counts }[] = [
  { path: "/signup", look: "signup", counts: {} },
  { path: "/pricing", look: "pricing", counts: { CRITICAL: 1, SERIOUS: 2 } },
  { path: "/customers", look: "grid", counts: { SERIOUS: 2, MODERATE: 1 } },
  {
    path: "/help",
    look: "text",
    counts: { CRITICAL: 1, MODERATE: 2, MINOR: 1 },
  },
];
export const ROWS = pages.length;
export const NEW_PAGES = ROWS - 1;
export const FIX_ROW = "/pricing";

const sitemap = [...pages.map((p) => p.path), "/blog/launch"];

/** A picture of the Projects screen. Every size inside is relative to its
 *  width, so the camera can zoom it like a photo. */
export function WorkspaceDemo({
  target,
  importing,
  imported,
  scanned,
  watching,
  rescanning,
  fixed,
  clean,
  onMeasure,
}: {
  /** The part under the spotlight. */
  target?: string;
  importing: boolean;
  imported: boolean;
  /** How many rows have their results. */
  scanned: number;
  watching: boolean;
  rescanning: boolean;
  /** The rescanned page came back clean. */
  fixed: boolean;
  /** The whole project did. */
  clean: boolean;
  onMeasure?: (box: PageBox) => void;
}) {
  const { root, rects } = useBoxes(onMeasure);
  const countsOf = (index: number): Counts =>
    clean || (fixed && pages[index]!.path === FIX_ROW)
      ? {}
      : pages[index]!.counts;
  const sum = (impact: Impact) =>
    pages.reduce(
      (n, _, i) => n + (i < scanned ? (countsOf(i)[impact] ?? 0) : 0),
      0,
    );
  const shown = (index: number) => index === 0 || imported;
  const busy = (index: number) =>
    index >= scanned || (rescanning && pages[index]!.path === FIX_ROW);

  return (
    <div className={styles.frame} ref={root} aria-hidden="true">
      <div className={styles.app}>
        <div className={styles.side}>
          <span className={styles.brand}>
            <LensMark /> Beacon
          </span>
          <span className={styles.nav} data-on="">
            <Layers /> Projects
          </span>
          <div className={styles.tree}>
            <b>
              <Globe2 /> northwind.app
            </b>
            {pages.map((page, i) => {
              const worst = impacts.find((impact) => countsOf(i)[impact]);
              return (
                <span key={page.path} data-shown={shown(i)}>
                  {busy(i) ? (
                    <i className={styles.waiting} />
                  ) : (
                    <SevDot impact={worst ?? "OK"} />
                  )}
                  {page.path}
                </span>
              );
            })}
          </div>
        </div>

        <div className={styles.main}>
          <div className={styles.heading}>
            <b>northwind.app</b>
            <span>{imported ? `${ROWS} pages` : "1 page"}</span>
            <span className={styles.button}>
              <Plus /> Add pages
            </span>
          </div>

          <div className={styles.totals} data-k="totals">
            {impacts.map((impact) => (
              <div key={impact} data-none={!sum(impact) || undefined}>
                <span>
                  <SevDot impact={impact} /> {impactNames[impact]}
                </span>
                <b key={sum(impact)}>{sum(impact)}</b>
              </div>
            ))}
          </div>

          <div className={styles.rows} data-k="rows">
            {pages.map((page, i) => {
              const counts = countsOf(i);
              const found = impacts.filter((impact) => counts[impact]);
              return (
                <div
                  key={page.path}
                  className={styles.row}
                  data-shown={shown(i)}
                  data-k={page.path === FIX_ROW ? "fix" : undefined}
                  style={{ "--i": i } as React.CSSProperties}
                >
                  <span className={styles.thumb} data-look={page.look}>
                    <i />
                    <i />
                    <i />
                    <i />
                    <ReededGlass state={busy(i) ? "scan" : "off"} flutes={6} />
                  </span>
                  <span className={styles.path}>
                    <b>{page.path}</b>
                    <small>northwind.app{page.path}</small>
                  </span>
                  <span className={styles.counts}>
                    {busy(i) ? (
                      <em>Scanning…</em>
                    ) : found.length ? (
                      found.map((impact) => (
                        <span key={impact} data-sev={impact}>
                          <SevDot impact={impact} />
                          <b>{counts[impact]}</b>
                        </span>
                      ))
                    ) : (
                      <span>
                        <SevDot impact="OK" /> Clean
                      </span>
                    )}
                  </span>
                  <span className={styles.button}>
                    <RotateCw data-turn={busy(i) || undefined} /> Rescan
                  </span>
                </div>
              );
            })}
          </div>

          <div className={styles.watch} data-k="watch" data-on={watching}>
            <b>Monitoring</b>
            <span className={styles.segments}>
              <span>Daily</span>
              <span>Weekly</span>
              <span>Monthly</span>
            </span>
            <span className={styles.when}>
              {watching ? "Mondays at 09:00 UTC" : "Off"}
            </span>
          </div>
        </div>

        <div className={styles.scrim} data-open={importing} />
        <div className={styles.slot} data-k="import">
          <div className={styles.dialog} data-open={importing}>
            <b>Choose pages</b>
            <small>
              <Globe2 /> northwind.app · {sitemap.length} pages
            </small>
            <div className={styles.paths}>
              {sitemap.map((path, i) => {
                const existing = i === 0;
                const picked = i <= NEW_PAGES;
                return (
                  <span
                    key={path}
                    data-picked={picked}
                    data-existing={existing || undefined}
                    style={{ "--i": i } as React.CSSProperties}
                  >
                    <i>
                      <Check strokeWidth={3.5} />
                    </i>
                    {path}
                    {existing && <em>Already added</em>}
                  </span>
                );
              })}
            </div>
            <span className={styles.primary}>Add {NEW_PAGES} pages</span>
          </div>
        </div>
      </div>
      <div className={styles.light}>
        <Spotlight rect={target ? rects[target] : undefined} />
      </div>
    </div>
  );
}
