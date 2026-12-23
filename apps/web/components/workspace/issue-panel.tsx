"use client";

import { useState } from "react";
import { ArrowUpRight, ScanLine } from "lucide-react";
import { toast } from "sonner";
import { issueStatuses, needsReason, statusNames, type IssueStatus } from "@beacon/core";
import { commentOnIssue, createTicket, updateIssues } from "@/app/actions/issue";
import { scheduleScan } from "@/app/actions/scan/schedule-scan";
import { runJourney } from "@/app/actions/journey";
import { Field } from "@/components/kit";
import { ActionForm, SelectField, useAction, useCan } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { priorityNames, type Priority } from "@/lib/priority";
import { ReasonDialog } from "./issue-table";

type Ticket = { id: string; key: string | null; url: string | null; error: string | null; closed: boolean; integration: { id: string; name: string } };

export function IssuePanel({
  issue,
  members,
  trackers,
}: {
  issue: {
    id: string; status: IssueStatus; priority: Priority; assigneeId: string | null; dueAt: string; labels: string[];
    tickets: Ticket[];
  };
  members: { value: string; label: string }[];
  trackers: { id: string; name: string }[];
}) {
  const can = useCan("triage");
  const { pending, run } = useAction();
  const [dismiss, setDismiss] = useState<IssueStatus | null>(null);
  const save = (change: Parameters<typeof updateIssues>[1]) =>
    run(async () => {
      const result = await updateIssues([issue.id], change);
      if (result.error) toast.error(result.error);
      return result;
    });
  // Beacon sets these two itself, so they only show while they're current.
  const statuses = issueStatuses.filter((status) => !["DETECTED", "REOPENED"].includes(status) || status === issue.status);
  const assignee = issue.assigneeId ?? "none";
  const people = members.some((member) => member.value === assignee) || assignee === "none" ? members : [...members, { value: assignee, label: "Former member" }];
  const waiting = trackers.filter((tracker) => !issue.tickets.some((ticket) => ticket.integration.id === tracker.id));
  return (
    <>
      <fieldset className="form" disabled={!can || pending} aria-busy={pending}>
        <SelectField
          label="Status"
          value={issue.status}
          options={statuses.map((value) => ({ value, label: statusNames[value] }))}
          onChange={(value) => (needsReason(value as IssueStatus) ? setDismiss(value as IssueStatus) : save({ status: value as IssueStatus }))}
        />
        <SelectField label="Assignee" value={assignee} options={[{ value: "none", label: "Nobody" }, ...people]} onChange={(value) => save({ assigneeId: value === "none" ? null : value })} />
        <SelectField label="Priority" value={issue.priority} options={Object.entries(priorityNames).map(([value, label]) => ({ value, label }))} onChange={(value) => save({ priority: value as Priority })} />
        <Field label="Due date">
          <Input type="date" key={issue.dueAt} defaultValue={issue.dueAt} onBlur={(event) => event.target.value !== issue.dueAt && save({ dueAt: event.target.value || null })} />
        </Field>
        <Field label="Labels" hint="Separate labels with commas.">
          <Input
            key={issue.labels.join()}
            defaultValue={issue.labels.join(", ")}
            placeholder="design-system, checkout"
            onKeyDown={(event) => event.key === "Enter" && event.currentTarget.blur()}
            onBlur={(event) => {
              const labels = event.target.value.split(",").map((label) => label.trim()).filter(Boolean);
              if (labels.join() !== issue.labels.join()) save({ labels });
            }}
          />
        </Field>
      </fieldset>
      <ReasonDialog status={dismiss} onClose={() => setDismiss(null)} action={(reason) => updateIssues([issue.id], { status: dismiss!, reason })} />
      {(issue.tickets.length > 0 || (can && waiting.length > 0)) && (
        <section className="stack mt-5" aria-label="Tickets">
          <h3 className="field-label">Tickets</h3>
          {issue.tickets.map((ticket) => (
            <div key={ticket.id} className="text-sm">
              {ticket.url ? (
                <a href={ticket.url} target="_blank" rel="noreferrer" className="quiet-link w-fit">
                  {ticket.integration.name} {ticket.key} {ticket.closed && "(closed)"} <ArrowUpRight />
                </a>
              ) : ticket.error ? (
                <>
                  <p className="form-error">{ticket.integration.name}: {ticket.error}</p>
                  {can && (
                    <Button variant="secondary" className="mt-2" disabled={pending} onClick={() => run(() => createTicket(issue.id, ticket.integration.id))}>
                      Try again
                    </Button>
                  )}
                </>
              ) : (
                <p className="text-ink-3">Creating a ticket in {ticket.integration.name}…</p>
              )}
            </div>
          ))}
          {can &&
            waiting.map((tracker) => (
              <Button
                key={tracker.id}
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  run(async () => {
                    const result = await createTicket(issue.id, tracker.id);
                    if (result.error) toast.error(result.error);
                    return result;
                  })
                }
              >
                Create in {tracker.name}
              </Button>
            ))}
        </section>
      )}
    </>
  );
}

/** Marks the fix as submitted, then scans to find out. */
export function VerifyFix({ issueId, routeId, journeyId, open }: { issueId: string; routeId: string | null; journeyId: string | null; open: boolean }) {
  const { pending, run } = useAction();
  const canScan = useCan("scan");
  if (!canScan || !open || (!routeId && !journeyId)) return null;
  return (
    <Button
      disabled={pending}
      onClick={() =>
        run(async () => {
          const started = routeId ? await scheduleScan(routeId, true) : await runJourney(journeyId!);
          if (started && "error" in started && started.error) {
            toast.error(started.error);
            return { error: started.error };
          }
          const result = await updateIssues([issueId], { status: "PENDING_VERIFICATION" });
          if (!result.error) toast.success("Scan started. The issue resolves if the problem is gone.");
          return result;
        })
      }
    >
      <ScanLine /> {pending ? "Starting…" : "Verify fix"}
    </Button>
  );
}

export function CommentForm({ issueId }: { issueId: string }) {
  if (!useCan("triage")) return null;
  return (
    <ActionForm action={(form) => commentOnIssue(issueId, form)} submit="Comment" saving="Posting…" variant="secondary" reset>
      <Field label="Comment">
        <textarea name="body" className="textarea" required maxLength={5000} placeholder="What you found, or what you changed" />
      </Field>
    </ActionForm>
  );
}
