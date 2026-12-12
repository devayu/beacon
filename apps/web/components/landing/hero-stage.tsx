"use client";
import { useCallback, useEffect, useState } from "react";
import { LensDemo } from "./lens-demo";
import styles from "@/app/landing.module.css";

const URL_TEXT = "https://northwind.app/signup";

/** Typed URL + animated capture. Purely illustrative; the sample site is made up. */
export function HeroStage() {
  const [typed, setTyped] = useState("");
  const [status, setStatus] = useState("Waiting for a URL");
  const onStatus = useCallback((s: string) => setStatus(s), []);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTyped(URL_TEXT);
      return;
    }
    let i = 0;
    const id = setInterval(() => {
      i++;
      setTyped(URL_TEXT.slice(0, i));
      if (i >= URL_TEXT.length) clearInterval(id);
    }, 38);
    return () => clearInterval(id);
  }, []);
  return (
    <div className={styles.stage}>
      <div className={styles.stageBar}>
        <span className={styles.typed}>{typed}</span>
        <span className="mono" role="status">
          {status}
        </span>
      </div>
      <LensDemo onStatus={onStatus} />
      <p className="sr-only">
        Example: a scan of a made-up sign-up page pins six barriers, such as an
        image without alt text and an unlabeled email field.
      </p>
    </div>
  );
}
