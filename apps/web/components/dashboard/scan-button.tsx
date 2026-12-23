"use client";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cancelScan, setScanPaused } from "@/app/actions/route/manage";
import { RefreshCw, Pause, Play, X } from "lucide-react";
import { toast } from "sonner";
import { useCan } from "@/components/kit/form";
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
  {
    follow = false,
    visitorPath,
  }: {
    /** Shows live progress of a scan that was started somewhere else. */
    follow?: boolean;
    /** A visitor's report stays on its own address. */
    visitorPath?: string;
  } = {},
) {
  const [manualId, setManualId] = useState<string>();
  const [changing, startTransition] = useTransition();
  // The page shows how a followed scan ended, so only a scan started here
  // also gets a toast.
  const { status, startPolling, isPolling, error } = useScanStatus(
    scanPaused || (activeScanId === manualId && scanRevision > 0),
    !manualId,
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
  function cancel() {
    if (!id || changing) return;
    startTransition(async () => {
      const result = await cancelScan(id).catch(() => ({
        error: "Couldn’t cancel the scan. Try again.",
      }));
      if (result.error) toast.error(result.error);
      else toast.success("Scan cancelled");
      router.refresh();
    });
  }
  const followed =
    follow && !scanPaused && activeScanId !== manualId ? activeScanId : undefined;
  useEffect(() => {
    if (followed) startPolling(followed);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only sets state
  }, [followed]);
  useEffect(() => {
    if (isPolling || !status) return;
    // Someone reading an older run keeps it when another scan finishes.
    if (status.step === "COMPLETED" && (manualId || visitorPath) && window.location.search)
      router.replace(visitorPath ?? "/routes/" + routeId);
    else if (["COMPLETED", "FAILED", "BLOCKED", "CANCELLED", "PAUSED"].includes(status.step))
      router.refresh();
  }, [status, isPolling, router, routeId, visitorPath, manualId]);
  async function start(verify: boolean) {
    if (busy || scanPaused) return;
    setSubmitting(true);
    try {
      const result = await scheduleScan(routeId, verify);
      if (isActionError(result)) {
        toast.error(result.error);
        router.refresh();
        return;
      }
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
    scan: () => start(false),
    /** Marked in the history as checking a fix. */
    verify: () => start(true),
    cancel,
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
  const allowed = useCan("scan");
  if (!allowed) return null;
  if (scan.canToggle)
    return (
      <span className="flex items-center gap-1">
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
      <button
        type="button"
        className="icon-action"
        aria-label="Cancel scan"
        title="Cancel scan"
        disabled={scan.changing}
        onClick={scan.cancel}
      >
        <X />
      </button>
      </span>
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
