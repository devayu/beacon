"use client";

import { useEffect, useState } from "react";
import { ChevronRight, Globe2, RotateCw, ScanLine } from "lucide-react";
import { SevDot } from "@/components/lens";
import { Button } from "@/components/ui/button";
import { impactNames } from "@/lib/issues";
import { demoFindings, LensDemo } from "./lens-demo";
import styles from "./hero-stage.module.css";

export function HeroStage() {
  const [active, setActive] = useState(0);
  const [scanning, setScanning] = useState(false);
  const finding = demoFindings[active]!;

  useEffect(() => {
    if (!scanning) return;
    const duration = matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 400
      : 1600;
    const timer = setTimeout(() => setScanning(false), duration);
    return () => clearTimeout(timer);
  }, [scanning]);

  return (
    <section
      id="demo"
      tabIndex={-1}
      className={`${styles.stage} surface`}
      aria-labelledby="demo-title"
    >
      <header className={styles.toolbar}>
        <h2 id="demo-title">
          <ScanLine size={20} aria-hidden />
          Sample report
        </h2>
        <ChevronRight className={styles.separator} size={15} aria-hidden />
        <span className={styles.url}>
          <Globe2 size={15} aria-hidden />
          northwind.app/signup
        </span>
        <span className={styles.status} role="status">
          {scanning ? <span className="spinner" /> : <SevDot impact="OK" />}
          {scanning ? "Scanning…" : "Scan complete"}
        </span>
        <Button
          size="sm"
          variant="secondary"
          aria-label="Replay scan"
          disabled={scanning}
          onClick={() => setScanning(true)}
        >
          <RotateCw aria-hidden />
          <span>Replay scan</span>
        </Button>
      </header>
      <div className={styles.body}>
        <div className={`${styles.canvas} canvas-texture`}>
          <LensDemo active={active} onSelect={setActive} scanning={scanning} />
        </div>
        <div className={styles.inspector}>
          <h3>
            Findings <span className="mono">{demoFindings.length}</span>
          </h3>
          <ol className={styles.list}>
            {demoFindings.map((item, index) => (
              <li key={item.k}>
                <button
                  type="button"
                  aria-current={active === index}
                  onClick={() => setActive(index)}
                >
                  <span className="finding-pin mono" data-sev={item.impact}>
                    {index + 1}
                  </span>
                  {item.label}
                  <span className={styles.impact}>
                    {impactNames[item.impact]}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <div
            className={`${styles.fix} surface-group`}
            aria-live="polite"
            aria-atomic="true"
          >
            <h4>{finding.title}</h4>
            <p>Suggested fix</p>
            <code className="well">{finding.fix}</code>
          </div>
        </div>
      </div>
    </section>
  );
}
