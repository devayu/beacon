"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import { Ellipsis, Pause, Play, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { deletePages, setMonitoringPaused } from "@/app/actions/route/manage";
import { deleteConfirmation } from "@/lib/delete-confirmation";
import { useCan } from "@/components/kit/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

type Target =
  | { kind: "page"; id: string; name: string }
  | { kind: "website"; id: string; name: string; count: number; paused: boolean };

function DeleteDialog({
  target,
  open,
  onOpenChange,
  fromReport = false,
}: {
  target: Target;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fromReport?: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const [confirmation, setConfirmation] = useState("");
  const expected = deleteConfirmation(target.kind);
  const matches = confirmation === expected;
  const mismatch = !expected.startsWith(confirmation);
  const website = target.kind === "website";
  const label = website ? "Delete website" : "Delete page";
  function remove() {
    if (!matches || pending) return;
    start(async () => {
      setError(undefined);
      try {
        const result = await deletePages(
          target.kind === "website"
            ? { kind: "website", id: target.id }
            : { kind: "page", id: target.id, fromReport },
          confirmation,
        );
        if (result.error) return setError(result.error);
        onOpenChange(false);
        toast.success(website ? "Website deleted" : "Page deleted");
      } catch (error) {
        unstable_rethrow(error);
        setError("Couldn’t delete this " + target.kind + ". Try again.");
      }
    });
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) {
          setError(undefined);
          setConfirmation("");
          onOpenChange(next);
        }
      }}
    >
      <DialogContent showCloseButton={!pending} className="sm:max-w-[440px]">
        <DialogHeader className="min-w-0">
          <DialogTitle>{label}?</DialogTitle>
          <DialogDescription className="break-words leading-relaxed">
            <bdi className="block font-medium text-ink [overflow-wrap:anywhere]">
              {target.name}
            </bdi>
            {target.kind === "website"
              ? `This stops scans and permanently deletes the website with ${target.count === 1 ? "its page" : "all " + target.count + " pages"}, issues, journeys, test profiles, captures and scan history.`
              : "This stops scans and permanently deletes this page, its issues, captures and scan history."}{" "}
            You can’t undo this.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-5"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            remove();
          }}
        >
          <label className="grid min-w-0 gap-2 text-sm text-ink-2">
            <span>
              To confirm, type{" "}
              <strong className="block select-all text-ink">{expected}</strong>
            </span>
            <Input
              value={confirmation}
              onChange={(event) => {
                setConfirmation(event.target.value);
                setError(undefined);
              }}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              disabled={pending}
              required
              aria-invalid={mismatch}
            />
          </label>
          {mismatch && (
            <p role="status" className="text-sm text-ink-2">
              Match the sentence exactly, including spaces and capital letters.
            </p>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || !matches}
            >
              {pending ? "Deleting…" : label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeletePageButton({
  id,
  url,
}: {
  id: string;
  url: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        className="sm:me-auto text-critical"
        onClick={() => setOpen(true)}
      >
        Delete page
      </Button>
      <DeleteDialog
        target={{ kind: "page", id, name: url }}
        open={open}
        onOpenChange={setOpen}
        fromReport
      />
    </>
  );
}

export function DeleteWebsiteButton(props: { id: string; name: string; count: number }) {
  const [open, setOpen] = useState(false);
  if (!useCan("admin")) return null;
  return (
    <>
      <Button type="button" variant="destructive" onClick={() => setOpen(true)}>
        Delete website
      </Button>
      <DeleteDialog
        target={{ kind: "website", paused: false, ...props }}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

export function ManageActions({ target }: { target: Target }) {
  const can = useCan("edit");
  const canDelete = useCan(target.kind === "website" ? "admin" : "edit");
  const [deleting, setDeleting] = useState(false);
  const [pending, start] = useTransition();
  const website = target.kind === "website";
  const label = (website ? "Website" : "Page") + " actions for " + target.name;
  function toggleMonitoring() {
    if (!website) return;
    start(async () => {
      const result = await setMonitoringPaused(target.id, !target.paused).catch(
        () => ({ error: "Couldn’t update monitoring. Try again." }),
      );
      if (result.error) toast.error(result.error);
      else
        toast.success(
          target.paused
            ? "Monitoring resumed for scheduled pages"
            : "Monitoring paused. Active scans will continue.",
        );
    });
  }
  if (!can) return null;
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="icon-action"
            disabled={pending}
            aria-label={label}
            title={label}
          >
            {pending ? <span className="spinner" /> : <Ellipsis />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-48">
          {website ? (
            <DropdownMenuItem onSelect={toggleMonitoring}>
              {target.paused ? <Play /> : <Pause />}
              {target.paused ? "Resume monitoring" : "Pause monitoring"}
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem asChild>
              <Link href={"/routes/" + target.id + "?settings=1"}>
                <Settings2 />
                Page settings
              </Link>
            </DropdownMenuItem>
          )}
          {canDelete && (
          <DropdownMenuItem
            variant="destructive"
            onSelect={() => setDeleting(true)}
          >
            <Trash2 />
            {website ? "Delete website" : "Delete page"}
          </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteDialog
        target={target}
        open={deleting}
        onOpenChange={setDeleting}
      />
    </>
  );
}
