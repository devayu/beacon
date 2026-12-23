"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Paddle confirms a payment a few seconds after the checkout closes. */
export function PlanPending() {
  const router = useRouter();
  const [tries, setTries] = useState(0);
  const waiting = tries < 15;
  useEffect(() => {
    if (!waiting) return;
    const id = setTimeout(() => { router.refresh(); setTries(tries + 1); }, 2000);
    return () => clearTimeout(id);
  }, [router, tries, waiting]);
  return (
    <p className="note" role="status">
      {waiting
        ? "Payment received. Turning on your plan…"
        : "Payment received, but Paddle is slow to confirm it. Your plan turns on by itself. You don’t need to pay again."}
    </p>
  );
}
