"use client";

import { useEffect, useState } from "react";
import { impactNames } from "@/lib/issues";
import { GlassGround } from "./glass-ground";
import { CLEAR_MS, demoFindings, LensDemo, sweepMark } from "./lens-demo";
import styles from "./auth-stage.module.css";

const points = [
  ["Pinned on the page", "Each barrier is numbered on a capture of your page."],
  ["Ranked by impact", "Fix what blocks people most, first."],
  ["Checked again", "Rescan after a fix, or on a schedule."],
];

/** The account screens' picture: the landing's glass ground, and a sample
 *  report whose glass clears once as the page opens. Decorative: what it
 *  shows is in the list beside it. */
export function AuthStage() {
  const [glass, setGlass] = useState<"idle" | "on" | "off">("idle");
  const [scanning, setScanning] = useState(true);
  const finding = demoFindings[0]!;

  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setGlass("off");
      setScanning(false);
      return;
    }
    setGlass("on");
    const timers = [
      setTimeout(() => {
        setGlass("off");
        sweepMark();
      }, 500),
      setTimeout(() => setScanning(false), 500 + CLEAR_MS),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <div className={styles.stage}>
      <GlassGround />
      <div className={styles.picture} aria-hidden="true" inert>
        <div className={styles.capture}>
          <LensDemo
            active={0}
            scanning={scanning}
            glass={glass}
            onSelect={() => {}}
          />
        </div>
        <div
          className={`${styles.card} surface`}
          data-shown={!scanning}
          data-sev={finding.impact}
        >
          <span className="finding-pin" data-sev={finding.impact}>
            1
          </span>
          <div>
            <p className={styles.sev}>{impactNames[finding.impact]}</p>
            <p className={styles.title}>{finding.title}</p>
            <code className="well">{finding.fix}</code>
          </div>
        </div>
      </div>
      <ul className={styles.points}>
        {points.map(([title, text]) => (
          <li key={title}>
            <b>{title}</b>
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}
