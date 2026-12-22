"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, Globe2, RotateCw, ScanLine } from "lucide-react";
import { SevDot } from "@/components/lens";
import { Button } from "@/components/ui/button";
import { impactNames } from "@/lib/issues";
import { CLEAR_MS, demoFindings, LensDemo, sweepMark } from "./lens-demo";
import styles from "./hero-stage.module.css";

export function HeroStage() {
  const [active, setActive] = useState(0);
  // Before the script runs the page waits behind glass ("idle"); it scans
  // when the report first comes into view, and again on Replay scan.
  const [glass, setGlass] = useState<"idle" | "on" | "off">("idle");
  const [scanning, setScanning] = useState(true);
  const canvas = useRef<HTMLDivElement>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const finding = demoFindings[active]!;

  const scan = useCallback((replay: boolean) => {
    timers.current.forEach(clearTimeout);
    timers.current.length = 0;
    setScanning(true);
    setGlass("on");
    // On replay the glass closes first (200ms), then clears again.
    timers.current.push(
      setTimeout(
        () => {
          setGlass("off");
          sweepMark();
        },
        replay ? 450 : 120,
      ),
      setTimeout(() => setScanning(false), (replay ? 450 : 120) + CLEAR_MS),
    );
  }, []);

  useEffect(() => {
    const list = timers.current;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setGlass("off");
      setScanning(false);
      return;
    }
    setGlass("on");
    const el = canvas.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        io.disconnect();
        scan(false);
      },
      { threshold: 0.45 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      list.forEach(clearTimeout);
    };
  }, [scan]);

  const replay = () => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setScanning(true);
      timers.current.push(setTimeout(() => setScanning(false), 400));
    } else scan(true);
  };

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
          onClick={replay}
        >
          <RotateCw aria-hidden />
          <span>Replay scan</span>
        </Button>
      </header>
      <div className={styles.body}>
        <div className={`${styles.canvas} canvas-texture`} ref={canvas}>
          <LensDemo
            active={active}
            onSelect={setActive}
            scanning={scanning}
            glass={glass}
          />
        </div>
        <div className={styles.inspector}>
          <h3>
            Findings <span>{demoFindings.length}</span>
          </h3>
          <ol className={styles.list}>
            {demoFindings.map((item, index) => (
              <li key={item.k}>
                <button
                  type="button"
                  aria-current={active === index}
                  onClick={() => setActive(index)}
                >
                  <span
                    className={`finding-pin ${styles.pin}`}
                    data-sev={item.impact}
                  >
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
