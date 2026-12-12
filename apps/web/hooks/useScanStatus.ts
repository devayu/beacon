"use client";

import { useState, useEffect } from "react";
import { toast } from "sonner";

type ScanStatus = { step: string; progress: number; message: string };

export function useScanStatus(interrupted = false) {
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
    function fail(message: string) {
      setError(message);
      setId(null);
      toast.error(message, { duration: Infinity });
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
        if (next.step === "FAILED")
          return fail("Scan failed. Check the URL and try again.");
        if (next.step === "COMPLETED") {
          setId(null);
          toast.success("Scan complete");
          return;
        }
        attempts = 0;
      } catch {
        if (abort.signal.aborted) return;
        if (++attempts >= 3)
          return fail(
            "Lost connection. Reload the page to check scan history.",
          );
      }
      timer = setTimeout(poll, 1500);
    }
    poll();
    return () => {
      abort.abort();
      clearTimeout(timer);
    };
  }, [id, interrupted]);
  return { status, startPolling, isPolling: !!id, error };
}
