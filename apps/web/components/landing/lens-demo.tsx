"use client";
import { useEffect, useRef, useState } from "react";
import { impactNames, type Impact } from "@/lib/issues";
import styles from "./demo.module.css";

/** Sample findings for the made-up Northwind page used in marketing. */
export const demoFindings: {
  k: string;
  impact: Impact;
  title: string;
  label: string;
  fix: string;
}[] = [
  {
    k: "hero",
    label: "Missing image alt text",
    impact: "CRITICAL",
    title: "Hero illustration has no alt text",
    fix: 'alt="Invoice marked paid, reminder sent"',
  },
  {
    k: "menu",
    label: "Unnamed menu button",
    impact: "CRITICAL",
    title: "Menu button has no accessible name",
    fix: 'aria-label="Open menu"',
  },
  {
    k: "email",
    label: "Unlabeled email field",
    impact: "SERIOUS",
    title: "Email field has no label",
    fix: '<label for="email">Work email</label>',
  },
  {
    k: "cta",
    label: "Low contrast on trial button",
    impact: "SERIOUS",
    title: "Trial button text is 2.6:1",
    fix: "background: #3a4351;  /* 9.8:1 */",
  },
  {
    k: "footer",
    label: "Links outside a landmark",
    impact: "MODERATE",
    title: "Footer links sit outside a landmark",
    fix: "<footer> instead of <div>",
  },
  {
    k: "h4",
    label: "Skipped heading level",
    impact: "MINOR",
    title: "Plan names jump from h2 to h4",
    fix: '<h3 class="plan">',
  },
];

type Rect = { x: number; y: number; w: number; h: number };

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
  onSelect,
}: {
  active: number;
  scanning: boolean;
  /** Reeded glass over the page: "on" hides it, "off" clears it flute by
   *  flute. "idle" is the server render: on, and clears by itself after a
   *  few seconds if the script never takes over. */
  glass?: "idle" | "on" | "off";
  onSelect: (index: number) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [rects, setRects] = useState<Record<string, Rect>>({});

  // Measure sample elements so pins land on them at any size.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const o = el.getBoundingClientRect();
      const next: Record<string, Rect> = {};
      el.querySelectorAll<HTMLElement>("[data-k]").forEach((n) => {
        const r = n.getBoundingClientRect();
        next[n.dataset.k!] = {
          x: r.left - o.left,
          y: r.top - o.top,
          w: r.width,
          h: r.height,
        };
      });
      setRects(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    el.querySelectorAll("[data-k]").forEach((node) => ro.observe(node));
    return () => ro.disconnect();
  }, []);

  const f = demoFindings[active]!;
  const r = rects[f.k];

  return (
    <div className={styles.lens} ref={root}>
      <div className={styles.site} aria-hidden="true">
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
      <div className={styles.overlay}>
        {scanning && glass === "off" && <span className="lens-sweep" />}
        {!scanning && r && (
          <span
            className="lens-spot"
            data-sev={f.impact}
            style={{
              left: r.x - 5,
              top: r.y - 5,
              width: r.w + 10,
              height: r.h + 10,
            }}
          />
        )}
        {!scanning &&
          demoFindings.map((d, i) => {
            const b = rects[d.k];
            if (!b) return null;
            return (
              <button
                key={d.k}
                type="button"
                className="lens-pin"
                data-sev={d.impact}
                aria-current={i === active}
                aria-label={`${i + 1}. ${impactNames[d.impact]}, ${d.title}`}
                style={
                  {
                    left: `clamp(22px, ${d.k === "hero" || d.k === "email" ? b.x : b.x + b.w - 4}px, 100% - 22px)`,
                    top: `clamp(22px, ${b.y + 4}px, 100% - 22px)`,
                    "--i": i,
                  } as React.CSSProperties
                }
                onClick={() => onSelect(i)}
              >
                {i + 1}
              </button>
            );
          })}
      </div>
    </div>
  );
}
