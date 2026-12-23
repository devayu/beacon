"use client";
import { Check } from "lucide-react";
import type { Impact } from "@/lib/issues";
import { Spotlight, useBoxes, type PageBox, type Rect } from "./page-box";
import styles from "./demo.module.css";

/** Sample findings for the made-up Northwind page used in marketing. */
export const demoFindings: {
  k: string;
  impact: Impact;
  title: string;
  /** The finding in a person's words, and who it stops. */
  headline: string;
  why: string;
  fix: string;
}[] = [
  {
    k: "hero",
    headline: "This picture says nothing.",
    why: "A screen reader skips it, or reads out the file name.",
    impact: "CRITICAL",
    title: "Hero illustration has no alt text",
    fix: 'alt="Invoice marked paid, reminder sent"',
  },
  {
    k: "menu",
    headline: "A button with no name.",
    why: "A screen reader says “button”. Nobody can tell it opens the menu.",
    impact: "CRITICAL",
    title: "Menu button has no accessible name",
    fix: 'aria-label="Open menu"',
  },
  {
    k: "email",
    headline: "A field that never says what it wants.",
    why: "The hint disappears as you type, and nothing else names the field.",
    impact: "SERIOUS",
    title: "Email field has no label",
    fix: '<label for="email">Work email</label>',
  },
  {
    k: "cta",
    headline: "Text too faint to read.",
    why: "White on grey is 2.6:1. People with low vision need at least 4.5:1.",
    impact: "SERIOUS",
    title: "Trial button text is 2.6:1",
    fix: "background: #3a4351;  /* 10:1 */",
  },
  {
    k: "footer",
    headline: "Links in no man’s land.",
    why: "Screen reader users jump from region to region. These links aren’t in one.",
    impact: "MODERATE",
    title: "Footer links sit outside a landmark",
    fix: "<footer> instead of <div>",
  },
  {
    k: "h4",
    headline: "A heading goes missing.",
    why: "The page jumps from h2 to h4, so people browsing by heading look for the h3.",
    impact: "MINOR",
    title: "Plan names jump from h2 to h4",
    fix: '<h3 class="plan">',
  },
];

/** Pins sit on a corner of their element. The menu button is smaller than a
 *  pin, so its pin stands beside it. */
const pinX = (key: string, b: Rect) =>
  key === "menu"
    ? `${b.x}px - 10px / var(--z, 1)`
    : key === "hero" || key === "email"
      ? `${b.x}px`
      : `${b.x + b.w - 4}px`;

/** Flutes in the reeded glass over the sample page. */
const FLUTES = 12;
/** The glass clears flute by flute: 55ms apart, 520ms each. */
export const CLEAR_MS = (FLUTES - 1) * 55 + 520;

/** Beacon's mark is the lamp: it turns once towards the page as the glass
 *  clears, and back. The light itself is never drawn. */
export function sweepMark() {
  const mark = document.querySelector<SVGElement>("header .lens-mark");
  const easing = getComputedStyle(document.documentElement)
    .getPropertyValue("--ease-sweep")
    .trim();
  mark?.animate(
    [
      { transform: "rotate(0deg)" },
      { transform: "rotate(38deg)", offset: 0.45 },
      { transform: "rotate(0deg)" },
    ],
    { duration: CLEAR_MS + 300, easing: easing || "ease-in-out" },
  );
}

export function LensDemo({
  active,
  scanning,
  glass = "off",
  fixed = false,
  onSelect,
  onMeasure,
}: {
  /** Index of the finding under the spotlight, or -1 for the whole page. */
  active: number;
  scanning: boolean;
  /** Reeded glass over the page: "on" hides it, "off" clears it flute by
   *  flute. "idle" is the server render: on, and clears by itself after a
   *  few seconds if the script never takes over. */
  glass?: "idle" | "on" | "off";
  /** Every finding resolved: pins turn into checks. */
  fixed?: boolean;
  onSelect: (index: number) => void;
  /** Must be stable (a state setter): it runs whenever the page resizes. */
  onMeasure?: (box: PageBox) => void;
}) {
  const { root, rects } = useBoxes(onMeasure);
  const f = demoFindings[active];
  const r = f && rects[f.k];

  return (
    <div className={styles.lens} ref={root}>
      <div
        className={styles.site}
        data-fixed={fixed || undefined}
        aria-hidden="true"
      >
        <div className={styles.nav}>
          <div className={styles.logo}>
            <i />
            Northwind
          </div>
          <div className={styles.links}>
            <span>Product</span>
            <span>Pricing</span>
            <span>Customers</span>
          </div>
          <div className={styles.right}>
            <span>Sign in</span>
            <span className={styles.menu} data-k="menu">
              <i />
            </span>
          </div>
        </div>
        <div className={styles.hero}>
          <div>
            <h3>Invoices your clients actually pay on time.</h3>
            <p>
              Send, chase and reconcile in one place. Reminders go out before
              you remember to.
            </p>
            <div className={styles.form}>
              <span className={styles.input} data-k="email">
                you@company.com
              </span>
              <span className={styles.cta} data-k="cta">
                Start free trial
              </span>
            </div>
          </div>
          <div className={styles.art} data-k="hero">
            <div className={styles.invoice}>
              <b />
              <i />
              <i style={{ width: "80%" }} />
              <i style={{ width: "60%" }} />
            </div>
            <span className={styles.stamp}>PAID</span>
          </div>
        </div>
        <div className={styles.plans}>
          {[
            ["Starter", "$12"],
            ["Team", "$39"],
            ["Scale", "$99"],
          ].map(([n, p], i) => (
            <div className={styles.plan} key={n}>
              <h4 data-k={i === 0 ? "h4" : undefined}>{n}</h4>
              <b>{p}</b>
              <i />
              <i />
            </div>
          ))}
        </div>
        <div className={styles.foot} data-k="footer">
          <span>Northwind</span>
          <span>Privacy</span>
          <span>Terms</span>
          <span>Status</span>
          <span>Contact</span>
        </div>
      </div>
      <div className={styles.glass} data-glass={glass} aria-hidden="true">
        {Array.from({ length: FLUTES }, (_, i) => (
          <i key={i} style={{ "--i": i } as React.CSSProperties} />
        ))}
      </div>
      {/* A picture of the report. The keyboard and screen reader way to the
          same findings is the text beside it. */}
      <div className={styles.overlay} aria-hidden="true">
        {scanning && glass === "off" && <span className="lens-sweep" />}
        {!scanning && <Spotlight rect={r} sev={f?.impact ?? "CRITICAL"} />}
        {!scanning &&
          demoFindings.map((d, i) => {
            const b = rects[d.k];
            if (!b) return null;
            return (
              <button
                key={d.k}
                type="button"
                className="lens-pin"
                data-sev={fixed ? "OK" : d.impact}
                aria-current={i === active}
                tabIndex={-1}
                style={
                  {
                    left: `clamp(22px / var(--z, 1), ${pinX(d.k, b)}, 100% - 22px / var(--z, 1))`,
                    top: `clamp(22px / var(--z, 1), ${b.y + 4}px, 100% - 22px / var(--z, 1))`,
                    "--i": i,
                  } as React.CSSProperties
                }
                onClick={() => onSelect(i)}
              >
                {fixed ? <Check size={14} strokeWidth={3} /> : i + 1}
              </button>
            );
          })}
      </div>
    </div>
  );
}
