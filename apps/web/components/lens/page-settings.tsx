"use client";

import { useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { Settings2 } from "lucide-react";
import { toast } from "sonner";
import { updatePageSettings } from "@/app/actions/route/update-page-settings";
import type { WorkspaceRoute } from "@/app/dal/routes/get-routes";
import RegisterRouteForm from "@/components/dashboard/register-route-form";
import { DeletePageButton } from "@/components/workspace/manage-actions";
import { CronSelector } from "@/components/cron-selector";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { pagePath } from "@/lib/url";
import { WEBSITE_TYPES } from "@/lib/zod-schemas";

export function PageSettings({ route }: { route: WorkspaceRoute }) {
  const open = useSearchParams().get("settings") === "1";
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function setOpen(next: boolean) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("settings", "1");
    else url.searchParams.delete("settings");
    window.history.replaceState(null, "", url);
    setError(null);
  }

  function save(data: FormData) {
    startTransition(async () => {
      const result = await updatePageSettings(route.id, data).catch(() => ({
        error: "Couldn’t save changes. Check your connection and try again.",
      }));
      if (result.error) return setError(result.error);
      setOpen(false);
      toast.success("Page settings saved");
    });
  }

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && setOpen(next)}>
      <DialogTrigger asChild>
        <button
          className="icon-action"
          aria-label="Page settings"
          title="Page settings"
        >
          <Settings2 />
        </button>
      </DialogTrigger>
      <DialogContent
        className="page-settings sm:max-w-[460px]"
        showCloseButton={!pending}
      >
        <DialogHeader className="min-w-0">
          <DialogTitle>Page settings</DialogTitle>
          <div className="flex items-center justify-between gap-3">
            <DialogDescription className="min-w-0 truncate" title={route.url}>
              <bdi>{route.url}</bdi>
            </DialogDescription>
            <RegisterRouteForm projectPage={route} />
          </div>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            save(new FormData(event.currentTarget));
          }}
        >
          <fieldset className="grid min-w-0 gap-4" disabled={pending}>
            <div className="grid gap-2">
              <Label htmlFor="page-name">Page name</Label>
              <Input
                id="page-name"
                name="name"
                defaultValue={route.customName ?? ""}
                placeholder={pagePath(route.url, route.url)}
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="website-type">Website type</Label>
              <Select name="type" defaultValue={route.type || "none"}>
                <SelectTrigger id="website-type" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Unspecified</SelectItem>
                  {WEBSITE_TYPES.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <section
              className="grid gap-3 pt-1"
              aria-labelledby="scan-preference"
            >
              <div>
                <label
                  id="scan-preference"
                  className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium"
                >
                  <Checkbox
                    name="monitor"
                    defaultChecked={!!route.nextScanAt}
                  />
                  Monitor this page
                </label>
                <p className="mt-1 text-[13px] leading-5 text-ink-3">
                  {route.monitoringPaused
                    ? "Project monitoring is paused. This schedule will apply when you resume monitoring."
                    : "Enable monitoring to run scans automatically."}{" "}
                  All times are UTC.
                </p>
              </div>
              <CronSelector defaultValue={route.frequency} />
            </section>
          </fieldset>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <DeletePageButton
              id={route.id}
              url={route.url}
              lastPage={route.lastPage}
            />
            <DialogClose asChild>
              <Button type="button" variant="outline" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? (
                <>
                  <span className="spinner" /> Saving…
                </>
              ) : (
                "Save changes"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
