"use client";

import { createContext, useContext, useId, useRef, useState, useTransition } from "react";
import { unstable_rethrow, useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { toast } from "sonner";
import type { Permission } from "@beacon/core";
import { Button, type ButtonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { PageUse } from "@/lib/page-limit";
import { cn } from "@/lib/utils";

/** What this person may do. The server checks again on every action. */
export const Permissions = createContext<Record<Permission, boolean> | null>(null);
export const useCan = (permission: Permission) => useContext(Permissions)?.[permission] ?? false;
/** Pages used, on plans that limit them. */
export const PlanUse = createContext<PageUse | null>(null);
export const usePlanUse = () => useContext(PlanUse);
export function Can({ permission, children }: { permission: Permission; children: React.ReactNode }) {
  return useCan(permission) ? children : null;
}

export type ActionResult = { error: string | null };
export type FormAction = (form: FormData) => Promise<ActionResult>;

const offline = "Couldn’t save. Check your connection and try again.";

export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  function run<T extends ActionResult>(action: () => Promise<T>, onDone?: (result: T) => void) {
    if (pending) return;
    start(async () => {
      setError(null);
      try {
        const result = await action();
        if (result.error) return setError(result.error);
        onDone?.(result);
        router.refresh();
      } catch (caught) {
        unstable_rethrow(caught);
        setError(offline);
      }
    });
  }
  return { pending, error, setError, run };
}

export function ActionForm({
  action,
  children,
  submit = "Save changes",
  saving = "Saving…",
  saved,
  variant = "default",
  permission,
  reset,
  className,
  footer,
}: {
  action: FormAction;
  children: React.ReactNode;
  submit?: string;
  saving?: string;
  /** Shown as a toast. */
  saved?: string;
  variant?: ButtonVariants["variant"];
  permission?: Permission;
  reset?: boolean;
  className?: string;
  footer?: React.ReactNode;
}) {
  const { pending, error, run } = useAction();
  const form = useRef<HTMLFormElement>(null);
  const allowed = useContext(Permissions)?.[permission ?? "scan"] ?? true;
  const locked = !!permission && !allowed;
  return (
    <form
      ref={form}
      className={cn("form", className)}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
        run(
          () => action(data),
          () => {
            if (saved) toast.success(saved);
            if (reset) form.current?.reset();
          },
        );
      }}
    >
      <fieldset disabled={pending || locked}>{children}</fieldset>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      <div className="form-foot">
        {locked ? (
          <p className="text-[13px] text-ink-3">Your role can view this, not change it.</p>
        ) : (
          <Button type="submit" variant={variant} disabled={pending} aria-busy={pending}>
            {pending ? saving : submit}
          </Button>
        )}
        {footer}
      </div>
    </form>
  );
}

export function FormDialog({
  trigger,
  title,
  detail,
  action,
  children,
  submit,
  saving = "Saving…",
  saved,
  wide,
  permission,
  open: controlled,
  onOpenChange,
}: {
  trigger?: React.ReactNode;
  title: string;
  detail?: React.ReactNode;
  action: FormAction;
  children: React.ReactNode;
  submit: string;
  saving?: string;
  saved?: string;
  wide?: boolean;
  permission?: Permission;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [own, setOwn] = useState(false);
  const { pending, error, setError, run } = useAction();
  const all = useContext(Permissions);
  const open = controlled ?? own;
  function change(next: boolean) {
    if (pending) return;
    setError(null);
    setOwn(next);
    onOpenChange?.(next);
  }
  if (permission && !all?.[permission]) return null;
  return (
    <Dialog open={open} onOpenChange={change}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className={wide ? "sm:max-w-[620px]" : "sm:max-w-[460px]"} showCloseButton={!pending}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {detail ? (
            <DialogDescription>{detail}</DialogDescription>
          ) : (
            <DialogDescription className="sr-only">{title}</DialogDescription>
          )}
        </DialogHeader>
        <form
          className="form"
          onSubmit={(event) => {
            event.preventDefault();
            event.stopPropagation();
            const data = new FormData(event.currentTarget);
            run(
              () => action(data),
              () => {
                if (saved) toast.success(saved);
                setOwn(false);
                onOpenChange?.(false);
              },
            );
          }}
        >
          <fieldset disabled={pending}>{children}</fieldset>
          {error && (
            <p role="alert" className="form-error">
              {error}
            </p>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button type="button" variant="secondary" disabled={pending}>
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? saving : submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A button that does one thing. With `confirm` it asks first. */
export function ActionButton({
  action,
  children,
  confirm,
  done,
  variant = "secondary",
  size,
  permission,
  className,
  label,
  icon,
}: {
  action: () => Promise<ActionResult>;
  children: React.ReactNode;
  confirm?: { title: string; detail: string; submit: string; safe?: boolean };
  done?: string;
  variant?: ButtonVariants["variant"];
  size?: ButtonVariants["size"];
  permission?: Permission;
  className?: string;
  label?: string;
  /** Shows the child as an icon-only control. Needs a label. */
  icon?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { pending, error, setError, run } = useAction();
  const all = useContext(Permissions);
  if (permission && !all?.[permission]) return null;
  function act() {
    run(
      async () => {
        const result = await action();
        // Without a dialog there's nowhere on screen for the message.
        if (result.error && !confirm) toast.error(result.error);
        return result;
      },
      () => {
        setOpen(false);
        if (done) toast.success(done);
      },
    );
  }
  const props = {
    type: "button" as const,
    disabled: pending,
    "aria-label": label,
    title: icon ? label : undefined,
    onClick: confirm ? () => setOpen(true) : act,
  };
  return (
    <>
      {icon ? (
        <button {...props} className={cn("icon-action", className)}>
          {pending && !confirm ? <span className="spinner" /> : children}
        </button>
      ) : (
        <Button {...props} variant={variant} size={size} className={className}>
          {children}
        </Button>
      )}
      {confirm && (
        <Dialog
          open={open}
          onOpenChange={(next) => {
            if (pending) return;
            setError(null);
            setOpen(next);
          }}
        >
          <DialogContent className="sm:max-w-[420px]" showCloseButton={!pending}>
            <DialogHeader>
              <DialogTitle>{confirm.title}</DialogTitle>
              <DialogDescription>{confirm.detail}</DialogDescription>
            </DialogHeader>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="secondary" disabled={pending}>
                  Cancel
                </Button>
              </DialogClose>
              <Button variant={confirm.safe ? "default" : "destructive"} onClick={act} disabled={pending}>
                {pending ? "Working…" : confirm.submit}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}

export function SelectField({
  name,
  label,
  options,
  defaultValue,
  value,
  onChange,
  hint,
  placeholder,
  hideLabel,
}: {
  name?: string;
  label: string;
  options: { value: string; label: string }[];
  defaultValue?: string;
  value?: string;
  onChange?: (value: string) => void;
  hint?: React.ReactNode;
  placeholder?: string;
  hideLabel?: boolean;
}) {
  const id = useId();
  return (
    <div className="field">
      <Label htmlFor={id} className={hideLabel ? "sr-only" : "field-label"}>
        {label}
      </Label>
      <Select name={name} defaultValue={defaultValue} value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="w-full min-w-0">
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {hint && <small>{hint}</small>}
    </div>
  );
}

export function CheckField({
  name,
  value,
  label,
  hint,
  defaultChecked,
  checked,
  onChange,
}: {
  name?: string;
  value?: string;
  label: React.ReactNode;
  hint?: React.ReactNode;
  defaultChecked?: boolean;
  checked?: boolean;
  onChange?: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <div className="check-field">
      <Checkbox
        id={id}
        name={name}
        value={value}
        defaultChecked={defaultChecked}
        checked={checked}
        onCheckedChange={onChange && ((next) => onChange(next === true))}
        aria-describedby={hint ? id + "-hint" : undefined}
      />
      <label htmlFor={id}>{label}</label>
      {hint && <small id={id + "-hint"}>{hint}</small>}
    </div>
  );
}

export function CopyField({ value, label, secret }: { value: string; label: string; secret?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn’t copy. Select the text and copy it.");
    }
  }
  return (
    <div className="copy-field well">
      <input
        readOnly
        value={value}
        aria-label={label}
        className="mono"
        data-secret={secret}
        onFocus={(event) => event.currentTarget.select()}
      />
      <button type="button" className="icon-action" onClick={copy} aria-label={copied ? "Copied" : "Copy " + label.toLowerCase()}>
        {copied ? <Check /> : <Copy />}
      </button>
    </div>
  );
}
