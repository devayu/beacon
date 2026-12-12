"use client";
import { useEffect, useRef, useState } from "react";
import { impactNames, type Impact } from "@/lib/issues";
import styles from "./demo.module.css";

/** Sample findings for the made-up Northwind page used in marketing. */
export const demoFindings: {
  k: string;
  impact: Impact;
  title: string;
  fix: string;
}[] = [
  { k: "hero", impact: "CRITICAL", title: "Hero illustration has no alt text", fix: 'alt="Invoice marked paid, reminder sent"' },
  { k: "menu", impact: "CRITICAL", title: "Menu button has no accessible name", fix: 'aria-label="Open menu"' },
  { k: "email", impact: "SERIOUS", title: "Email field has no label", fix: '<label for="email">Work email</label>' },
  { k: "cta", impact: "SERIOUS", title: "Trial button text is 2.6:1", fix: "background: #3a4351;  /* 9.8:1 */" },
  { k: "footer", impact: "MODERATE", title: "Footer links sit outside a landmark", fix: "<footer> instead of <div>" },
  { k: "h4", impact: "MINOR", title: "Plan names jump from h2 to h4", fix: '<h3 class="plan">' },
];

type Rect = { x: number; y: number; w: number; h: number };

export function LensDemo({
  onStatus,
  autoplay = true,
}: {
  onStatus?: (s: string) => void;
  autoplay?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [rects, setRects] = useState<Record<string, Rect>>({});
  const [active, setActive] = useState(0);
  const [phase, setPhase] = useState<"idle" | "sweep" | "pins">(autoplay ? "idle" : "pins");
  const [held, setHeld] = useState(false);

  // Measure sample elements so pins land on them at any size.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const o = el.getBoundingClientRect();
      const next: Record<string, Rect> = {};
      el.querySelectorAll<HTMLElement>("[data-k]").forEach((n) => {
        const r = n.getBoundingClientRect();
        next[n.dataset.k!] = { x: r.left - o.left, y: r.top - o.top, w: r.width, h: r.height };
      });
      setRects(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Sweep, then reveal pins, then cycle through findings.
  useEffect(() => {
    if (!autoplay) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setPhase("pins");
      onStatus?.("6 barriers found");
      return;
    }
    const t1 = setTimeout(() => {
      setPhase("sweep");
      onStatus?.("Capturing page and running axe-core");
    }, 1400);
    const t2 = setTimeout(() => {
      setPhase("pins");
      onStatus?.("6 barriers found");
    }, 3000);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [autoplay, onStatus]);

  useEffect(() => {
    if (phase !== "pins" || held) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return;
    const id = setInterval(() => {
      if (!document.hidden) setActive((a) => (a + 1) % demoFindings.length);
    }, 2800);
    return () => clearInterval(id);
  }, [phase, held]);

  const f = demoFindings[active]!;
  const r = rects[f.k];
  const width = root.current?.clientWidth ?? 0;
  let cardX = r ? r.x + r.w + 16 : 0;
  let cardY = r ? r.y - 8 : 0;
  if (r && cardX + 260 > width) {
    cardX = Math.max(8, r.x - 276);
    if (cardX === 8) {
      cardX = Math.min(Math.max(8, r.x), width - 268);
      cardY = r.y + r.h + 14;
    }
  }
  cardY = Math.max(8, Math.min(cardY, (root.current?.clientHeight ?? 0) - 130));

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
            <p>Send, chase and reconcile in one place. Reminders go out before you remember to.</p>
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
      <div className={styles.overlay}>
        {phase === "sweep" && <span className="lens-sweep" />}
        {phase === "pins" && r && (
          <span
            className="lens-spot"
            data-sev={f.impact}
            style={{ left: r.x - 5, top: r.y - 5, width: r.w + 10, height: r.h + 10 }}
          />
        )}
        {phase === "pins" &&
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
                aria-label={`${impactNames[d.impact]}: ${d.title}`}
                style={
                  {
                    left: Math.min(b.x + b.w - 4, width - 16),
                    top: Math.max(b.y + 4, 16),
                    "--i": i,
                  } as React.CSSProperties
                }
                onClick={() => {
                  setHeld(true);
                  setActive(i);
                }}
              >
                {i + 1}
              </button>
            );
          })}
      </div>
      {phase === "pins" && r && (
        <div className={styles.card} style={{ left: cardX, top: cardY }} aria-live="polite">
          <span className="sev-tag" data-sev={f.impact}>
            <i className="sev-dot" data-sev={f.impact} />
            {impactNames[f.impact]}
          </span>
          <h4>{f.title}</h4>
          <code>{f.fix}</code>
        </div>
      )}
    </div>
  );
}
