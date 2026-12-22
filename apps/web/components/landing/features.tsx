import { Check, RotateCw } from "lucide-react";
import { SevDot } from "@/components/lens";
import { impactNames, type Impact } from "@/lib/issues";
import styles from "./features.module.css";

/* What Beacon does, each with a small piece of the real product beside it.
   The pictures are decorative (aria-hidden): every fact they show is in the
   text next to them. */

const ranked: { impact: Impact; n: number }[] = [
  { impact: "CRITICAL", n: 2 },
  { impact: "SERIOUS", n: 2 },
  { impact: "MODERATE", n: 1 },
  { impact: "MINOR", n: 1 },
];

const sitemap: { path: string; state: "on" | "off" | "added" }[] = [
  { path: "/", state: "added" },
  { path: "/pricing", state: "on" },
  { path: "/signup", state: "on" },
  { path: "/blog/launch", state: "off" },
];

export function Features() {
  return (
    <ul className={styles.grid}>
      <li className={`${styles.cell} ${styles.wide} surface`}>
        <div>
          <h3>Findings pinned to the page</h3>
          <p>
            Every finding sits on a full-page capture, numbered on the element
            that fails. Select a pin for the markup, the rule and the fix.
          </p>
        </div>
        <div className={styles.capture} aria-hidden="true">
          <span className={styles.bar} />
          <span className={styles.line} style={{ width: "58%" }} />
          <span className={styles.line} style={{ width: "44%" }} />
          <span className={styles.block} data-sev="CRITICAL">
            <span className="finding-pin" data-sev="CRITICAL">
              1
            </span>
          </span>
          <span className={styles.field}>
            <span className="finding-pin" data-sev="SERIOUS">
              3
            </span>
          </span>
          <span className={styles.menu}>
            <span className="finding-pin" data-sev="CRITICAL">
              2
            </span>
          </span>
        </div>
      </li>

      <li className={`${styles.cell} surface`}>
        <div>
          <h3>Ranked by impact</h3>
          <p>
            Each finding is scored on how badly it blocks people, so the top of
            the list is the first thing to fix.
          </p>
        </div>
        <ol className={styles.ranked} aria-hidden="true">
          {ranked.map(({ impact, n }) => (
            <li key={impact}>
              <SevDot impact={impact} />
              {impactNames[impact]}
              <b>{n}</b>
              <span
                className={styles.meter}
                data-sev={impact}
                style={{ "--n": n } as React.CSSProperties}
              />
            </li>
          ))}
        </ol>
      </li>

      <li className={`${styles.cell} surface`}>
        <div>
          <h3>Import from your sitemap</h3>
          <p>
            Enter a site and Beacon reads its sitemap. Pick the pages to scan;
            pages you already added are marked.
          </p>
        </div>
        <ul className={styles.sitemap} aria-hidden="true">
          {sitemap.map(({ path, state }) => (
            <li key={path} data-state={state}>
              <span className={styles.box}>
                {state !== "off" && <Check size={12} strokeWidth={3} />}
              </span>
              {path}
              {state === "added" && <em>Already added</em>}
            </li>
          ))}
        </ul>
      </li>

      <li className={`${styles.cell} surface`}>
        <div>
          <h3>Scans on a schedule</h3>
          <p>
            Rescan each page daily, weekly or monthly. Pause monitoring for a
            whole project and resume it later.
          </p>
        </div>
        <div className={styles.schedule} aria-hidden="true">
          <span className={styles.segments}>
            <span>Daily</span>
            <span data-on="">Weekly</span>
            <span>Monthly</span>
          </span>
          <span className={styles.when}>Mondays at 09:00 UTC</span>
        </div>
      </li>

      <li className={`${styles.cell} surface`}>
        <div>
          <h3>Verify every fix</h3>
          <p>
            Ship the change, select Verify fix, and Beacon scans the page again
            to confirm the barrier is gone.
          </p>
        </div>
        <div className={styles.verify} aria-hidden="true">
          <span className={styles.row} data-was="">
            <SevDot impact="CRITICAL" />
            Missing image alt text
          </span>
          <span className={styles.arrow}>
            <RotateCw size={14} /> Verify fix
          </span>
          <span className={styles.row}>
            <SevDot impact="OK" />
            Fixed in the latest scan
          </span>
        </div>
      </li>
    </ul>
  );
}
