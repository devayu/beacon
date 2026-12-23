"use client";

import Link from "next/link";
import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { isViewport, issueStatuses, needsReason, statusNames, viewports, type IssueStatus } from "@beacon/core";
import type { IssueRow } from "@/app/dal/issues";
import { updateIssues } from "@/app/actions/issue";
import { Field, RowArrow, StatusTag } from "@/components/kit";
import { FormDialog, useAction, useCan } from "@/components/kit/form";
import { SevDot } from "@/components/lens";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { impactNames } from "@/lib/issues";
import { priorityNames, type Priority } from "@/lib/priority";

type Option = { value: string; label: string };

function BulkMenu({ label, options, onPick, disabled }: { label: string; options: Option[]; onPick: (value: string) => void; disabled: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" disabled={disabled}>
          {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="max-h-80 overflow-y-auto">
        {options.map((option) => (
          <DropdownMenuItem key={option.value} onSelect={() => onPick(option.value)}>
            {option.label}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function IssueTable({ rows, members, showWebsite, total }: { rows: IssueRow[]; members: Option[]; showWebsite: boolean; total: number }) {
  const [selected, setSelected] = useState<string[]>([]);
  const [dismiss, setDismiss] = useState<IssueStatus | null>(null);
  const { pending, run } = useAction();
  const canTriage = useCan("triage");
  const ids = selected.filter((id) => rows.some((row) => row.id === id));
  const people = new Map(members.map(({ value, label }) => [value, label]));
  const apply = (change: Parameters<typeof updateIssues>[1]) =>
    run(async () => {
      const result = await updateIssues(ids, change);
      if (result.error) toast.error(result.error);
      return result;
    }, () => {
      toast.success(`${ids.length} ${ids.length === 1 ? "issue" : "issues"} updated`);
      setSelected([]);
    });
  return (
    <>
      {canTriage && (
        <div className="bulk" data-active={ids.length > 0}>
          <span className="select-all">
            <Checkbox
              id="select-issues"
              checked={ids.length === rows.length ? true : ids.length ? "indeterminate" : false}
              onCheckedChange={(on) => setSelected(on === true ? rows.map((row) => row.id) : [])}
            />
            <label htmlFor="select-issues">{ids.length ? `${ids.length} selected` : `${total.toLocaleString("en")} ${total === 1 ? "issue" : "issues"}`}</label>
          </span>
          {ids.length > 0 && (
            <>
              <BulkMenu
                label="Status"
                disabled={pending}
                options={issueStatuses.filter((status) => status !== "DETECTED" && status !== "REOPENED").map((value) => ({ value, label: statusNames[value] }))}
                onPick={(value) => (needsReason(value as IssueStatus) ? setDismiss(value as IssueStatus) : apply({ status: value as IssueStatus }))}
              />
              <BulkMenu label="Assign" disabled={pending} options={[{ value: "", label: "Nobody" }, ...members]} onPick={(value) => apply({ assigneeId: value || null })} />
              <BulkMenu label="Priority" disabled={pending} options={Object.entries(priorityNames).map(([value, label]) => ({ value, label }))} onPick={(value) => apply({ priority: value as Priority })} />
              <FormDialog
                trigger={<Button variant="secondary">Add label</Button>}
                title="Add a label"
                action={(form) => updateIssues(ids, { addLabel: String(form.get("label")) })}
                submit="Add label"
                saved="Label added"
              >
                <Field label="Label">
                  <Input name="label" required maxLength={40} placeholder="design-system" autoComplete="off" />
                </Field>
              </FormDialog>
              <button type="button" className="icon-action ms-auto" aria-label="Clear selection" title="Clear selection" onClick={() => setSelected([])}>
                <X />
              </button>
            </>
          )}
        </div>
      )}
      <ReasonDialog status={dismiss} count={ids.length} onClose={() => setDismiss(null)} action={(reason) => updateIssues(ids, { status: dismiss!, reason })} />
      <ul className="rows surface">
        {rows.map((row) => {
          const [viewport] = row.variant.split("|");
          const overdue = row.dueAt && row.dueAt < new Date();
          return (
            <li key={row.id} className="issue-row">
              {canTriage && (
                <Checkbox
                  aria-label={"Select " + row.help}
                  checked={ids.includes(row.id)}
                  onCheckedChange={(on) => setSelected((now) => (on === true ? [...now, row.id] : now.filter((id) => id !== row.id)))}
                />
              )}
              <Link href={"/issues/" + row.id} className="row" data-wide>
                <SevDot impact={row.impact} />
                <span className="min-w-0">
                  <b>{row.help}</b>
                  <small>
                    <span className="sr-only">{impactNames[row.impact]}. </span>
                    {[showWebsite && (row.project.name || row.project.host), row.place, isViewport(viewport) && viewports[viewport].name, row.environment, ...row.labels]
                      .filter(Boolean)
                      .join(" · ")}
                  </small>
                </span>
                <span className="row-page">
                  <StatusTag status={row.status} />
                </span>
                <span className="row-page truncate">
                  {row.assigneeId ? (people.get(row.assigneeId) ?? "Former member") : <span className="text-ink-4">Unassigned</span>}
                  {row.dueAt && <small data-late={overdue}>{(overdue ? "Overdue " : "Due ") + row.dueAt.toISOString().slice(0, 10)}</small>}
                </span>
                <span className="row-meta">
                  {row.count} {row.count === 1 ? "element" : "elements"}
                </span>
                <RowArrow />
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function ReasonDialog({
  status,
  count = 1,
  onClose,
  action,
}: {
  status: IssueStatus | null;
  count?: number;
  onClose: () => void;
  action: (reason: string) => Promise<{ error: string | null }>;
}) {
  return (
    <FormDialog
      open={!!status}
      onOpenChange={(open) => !open && onClose()}
      title={status === "FALSE_POSITIVE" ? "Mark as false positive" : "Accept the risk"}
      detail="Your name and reason stay on the issue and appear in reports. It reopens if new elements have the same problem."
      action={(form) => action(String(form.get("reason")))}
      submit={status === "FALSE_POSITIVE" ? "Mark as false positive" : "Accept risk"}
      saved={count === 1 ? "Issue updated" : `${count} issues updated`}
    >
      <Field label="Reason">
        <textarea name="reason" className="textarea" required minLength={3} maxLength={1000} placeholder={status === "FALSE_POSITIVE" ? "The label is set by the design system at runtime." : "The vendor fixes this in their next release."} />
      </Field>
    </FormDialog>
  );
}
