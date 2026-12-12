"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonVariants } from "@/components/ui/button";
import { useScanStatus } from "@/hooks/useScanStatus";
import { scheduleScan } from "@/app/actions/scan/schedule-scan";
import { isActionError } from "@/lib/error";

/** Starts a scan for a page and follows it until it finishes. */
export function useRouteScan(routeId: string) {
  const { status, startPolling, isPolling, error } = useScanStatus();
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const busy = submitting || isPolling;
  useEffect(() => {
    if (isPolling || !status) return;
    if (status.step === "COMPLETED" && window.location.search)
      router.replace("/routes/" + routeId);
    else if (status.step === "COMPLETED" || status.step === "FAILED")
      router.refresh();
  }, [status, isPolling, router, routeId]);
  async function scan() {
    if (busy) return;
    setSubmitting(true);
    try {
      const result = await scheduleScan(routeId);
      if (isActionError(result)) throw new Error(result.error);
      startPolling(result.statusId);
      router.refresh();
    } catch {
      toast.error("Could not start the scan. Check your connection and try again.", {
        duration: Infinity,
      });
    } finally {
      setSubmitting(false);
    }
  }
  return {
    busy,
    scan,
    error,
    progress: submitting ? 0 : (status?.progress ?? 0),
    message: submitting ? "Queuing scan…" : (status?.message ?? "Starting…"),
  };
}
export type RouteScan = ReturnType<typeof useRouteScan>;

export function ScanControl({
  scan,
  label = "Rescan",
  variant = "secondary",
}: {
  scan: RouteScan;
  label?: string;
  variant?: ButtonVariants["variant"];
}) {
  return (
    <Button
      variant={variant}
      disabled={scan.busy}
      aria-busy={scan.busy}
      onClick={scan.scan}
      className="group min-w-[112px]"
    >
      <RefreshCw
        className={
          scan.busy
            ? "animate-spin"
            : "transition-transform duration-500 ease-[var(--ease-out)] group-hover:rotate-180"
        }
      />
      {scan.busy ? `Scanning ${scan.progress}%` : label}
    </Button>
  );
}

export function ScanButton({
  routeId,
  label = "Scan",
  variant,
}: {
  routeId: string;
  label?: string;
  variant?: ButtonVariants["variant"];
}) {
  const scan = useRouteScan(routeId);
  return (
    <>
      <ScanControl scan={scan} label={label} variant={variant} />
      <span role="status" className="sr-only">
        {scan.busy ? scan.message : scan.error}
      </span>
    </>
  );
}
