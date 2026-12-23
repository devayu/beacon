"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setScanPaused } from "@/app/actions/route/manage";
import { RefreshCw, Pause, Play } from "lucide-react";
import { toast } from "sonner";
import { Button, type ButtonVariants } from "@/components/ui/button";
import { useScanStatus } from "@/hooks/useScanStatus";
import { scheduleScan } from "@/app/actions/scan/schedule-scan";
import { isActionError } from "@/lib/error";

/** Starts a scan for a page and follows it until it finishes. */
type ScanState = {
  activeScanId?: string;
  scanPaused: boolean;
  scanRevision: number;
};
export function useRouteScan(
  routeId: string,
  { activeScanId, scanPaused, scanRevision }: ScanState,
  // A visitor's report has no workspace around it to refresh, so it follows
  // the running scan itself and stays on its own address.
  visitorPath?: string,
) {
  const [manualId, setManualId] = useState<string>();
  const [changing, startTransition] = useTransition();
  const { status, startPolling, isPolling, error } = useScanStatus(
    scanPaused || (activeScanId === manualId && scanRevision > 0),
    !!visitorPath,
  );
  const [submitting, setSubmitting] = useState(false);
  const router = useRouter();
  const id = activeScanId ?? (isPolling ? manualId : undefined);
  const busy = !scanPaused && (submitting || !!id);
  function toggle() {
    if (!id || changing) return;
    startTransition(async () => {
      const result = await setScanPaused(id, !scanPaused).catch(() => ({
        error: "Couldn’t update the scan. Try again.",
      }));
      if (result.error) {
        toast.error(result.error);
        router.refresh();
      }
    });
  }
  const follow = visitorPath ? activeScanId : undefined;
  useEffect(() => {
    if (follow) startPolling(follow);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only sets state
  }, [follow]);
  useEffect(() => {
    if (isPolling || !status) return;
    if (status.step === "COMPLETED" && window.location.search)
      router.replace(visitorPath ?? "/routes/" + routeId);
    else if (["COMPLETED", "FAILED", "PAUSED"].includes(status.step))
      router.refresh();
  }, [status, isPolling, router, routeId, visitorPath]);
  async function scan() {
    if (busy || scanPaused) return;
    setSubmitting(true);
    try {
      const result = await scheduleScan(routeId);
      if (isActionError(result)) throw new Error(result.error);
      setManualId(result.jobDbId);
      startPolling(result.statusId);
      router.refresh();
    } catch {
      toast.error(
        "Could not start the scan. Check your connection and try again.",
        {
          duration: Infinity,
        },
      );
    } finally {
      setSubmitting(false);
    }
  }
  return {
    busy,
    paused: scanPaused,
    canToggle: !!id,
    changing,
    toggle,
    scan,
    error,
    progress: submitting ? 0 : (status?.progress ?? 0),
    message: scanPaused
      ? "Scan paused"
      : activeScanId && !isPolling
        ? "Scan in progress…"
        : submitting
          ? "Queuing scan…"
          : (status?.message ?? "Starting…"),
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
  if (scan.canToggle)
    return (
      <Button
        variant={variant}
        className="min-w-[112px]"
        onClick={scan.toggle}
        disabled={scan.changing}
        title={scan.message}
      >
        {scan.paused ? <Play /> : <Pause />}
        {scan.paused ? "Resume scan" : "Pause scan"}
      </Button>
    );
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
      {scan.busy
        ? scan.progress
          ? `Scanning ${scan.progress}%`
          : "Scanning…"
        : label}
    </Button>
  );
}

export function ScanButton({
  routeId,
  state,
  label = "Scan",
  variant,
}: {
  routeId: string;
  state: ScanState;
  label?: string;
  variant?: ButtonVariants["variant"];
}) {
  const scan = useRouteScan(routeId, state);
  return (
    <>
      <ScanControl scan={scan} label={label} variant={variant} />
      <span role="status" className="sr-only">
        {scan.busy || scan.paused ? scan.message : scan.error}
      </span>
    </>
  );
}
