"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";

type ScanStatus = { step: string; progress: number; message: string };

/** `quiet` leaves the outcome to the page, when the page itself shows it. */
export function useScanStatus(interrupted = false, quiet = false) {
  const [status, setStatus] = useState<ScanStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [id, setId] = useState<string | null>(null);
  function startPolling(next: string) {
    setStatus(null);
    setError(null);
    setId(next);
  }
  useEffect(() => {
    if (!id) return;
    if (interrupted) {
      setStatus(null);
      setId(null);
      return;
    }
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let attempts = 0;
    function fail(message: string, silent = false) {
      setError(message);
      setId(null);
      if (!silent) toast.error(message, { duration: Infinity });
    }
    async function poll() {
      try {
        const response = await fetch(`/api/jobs/${id}/status`, {
          signal: abort.signal,
          cache: "no-store",
        });
        if (response.status === 401)
          return fail("Sign in again to see the scan.");
        if (response.status === 404)
          return fail("Status expired. Check scan history for the result.");
        if (!response.ok) throw new Error();
        const next: ScanStatus = await response.json();
        if (abort.signal.aborted) return;
        setStatus(next);
        if (next.step === "PAUSED") {
          setId(null);
          return;
        }
        if (next.step === "FAILED" || next.step === "BLOCKED")
          return fail(next.message, quiet);
        if (next.step === "CANCELLED") {
          setId(null);
          return;
        }
        if (next.step === "COMPLETED") {
          setId(null);
          if (!quiet) toast.success("Scan complete");
          return;
        }
        attempts = 0;
      } catch {
        if (abort.signal.aborted) return;
        if (++attempts >= 3)
          return fail("Lost connection. Reload the page to see the result.");
      }
      timer = setTimeout(poll, 1500);
    }
    poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [id, interrupted, quiet]);
  return { status, startPolling, isPolling: !!id, error };
}
