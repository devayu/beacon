"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { Paperclip, X } from "lucide-react";
import { toast } from "sonner";
import type { ManualCheck } from "@beacon/core";
import { addEvidence, removeEvidence, saveResult } from "@/app/actions/assessment";
import { Panel, plural } from "@/components/kit";
import { ActionButton, useAction, useCan } from "@/components/kit/form";
import { Segmented } from "@/components/lens/segmented";
import { Button } from "@/components/ui/button";

type Check = ManualCheck & { result: "PASS" | "FAIL" | "NOT_APPLICABLE" | null; notes: string; updatedBy?: string; files: { id: string; name: string; type: string }[]; issues: number };

const results = [
  { value: "PASS", label: "Pass" },
  { value: "FAIL", label: "Fail" },
  { value: "NOT_APPLICABLE", label: "Doesn’t apply" },
] as const;

function CheckRow({ assessmentId, websiteId, check, locked }: { assessmentId: string; websiteId: string; check: Check; locked: boolean }) {
  const { pending, run } = useAction();
  const [result, setResult] = useState(check.result);
  const [open, setOpen] = useState(!!check.notes || check.files.length > 0);
  const notes = useRef(check.notes);
  const file = useRef<HTMLInputElement>(null);
  const save = (input: Parameters<typeof saveResult>[2], undo?: () => void) =>
    run(async () => {
      const saved = await saveResult(assessmentId, check.key, input);
      if (saved.error) {
        toast.error(saved.error);
        undo?.();
      }
      return saved;
    });
  return (
    <li className="check" data-result={result ?? "none"}>
      <div className="check-head">
        <div className="min-w-0">
          <b>{check.title}</b>
          <small>
            {check.detail}
            {check.issues > 0 && (
              <>
                {" · "}
                <Link href={`/websites/${websiteId}/issues?criterion=${check.key.slice(5)}`} className="underline">{plural(check.issues, "open automated issue")}</Link>
              </>
            )}
          </small>
        </div>
        <fieldset disabled={locked}>
          <Segmented
            label={"Result for " + check.title}
            value={(result ?? "") as "PASS"}
            options={[...results]}
            onChange={(next) => {
              const before = result;
              // Choosing the same answer again clears it.
              const value = next === before ? null : next;
              setResult(value);
              if (value === "FAIL") setOpen(true);
              save({ result: value }, () => setResult(before));
            }}
          />
        </fieldset>
      </div>
      <details className="more-fields" open={open} onToggle={(event) => setOpen(event.currentTarget.open)}>
        <summary>Notes and evidence{check.files.length ? ` (${check.files.length})` : ""}</summary>
        <div className="stack mt-3">
          <textarea
            className="textarea"
            aria-label={"Notes for " + check.title}
            defaultValue={check.notes}
            disabled={locked}
            maxLength={5000}
            placeholder="What you did, what happened, and where"
            onBlur={(event) => {
              const value = event.target.value.trim();
              if (value === notes.current) return;
              const before = notes.current;
              notes.current = value;
              save({ notes: value }, () => (notes.current = before));
            }}
          />
          {check.files.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {check.files.map((item) => (
                <li key={item.id} className="file-chip">
                  <a href={"/api/files/" + item.id} target="_blank" rel="noreferrer"><Paperclip size={14} aria-hidden /> <span className="truncate">{item.name}</span></a>
                  {!locked && <ActionButton icon label={"Remove " + item.name} action={() => removeEvidence(item.id)}><X /></ActionButton>}
                </li>
              ))}
            </ul>
          )}
          {!locked && (
            <>
              <input
                ref={file}
                type="file"
                hidden
                accept="image/png,image/jpeg,image/webp,application/pdf,text/plain"
                onChange={(event) => {
                  const chosen = event.target.files?.[0];
                  event.target.value = "";
                  if (!chosen) return;
                  const form = new FormData();
                  form.set("file", chosen);
                  run(async () => {
                    const saved = await addEvidence(assessmentId, check.key, form);
                    if (saved.error) toast.error(saved.error);
                    return saved;
                  });
                }}
              />
              <Button type="button" variant="ghost" className="w-fit" disabled={pending} onClick={() => file.current?.click()}><Paperclip /> Attach a file</Button>
            </>
          )}
          {check.updatedBy && <p className="text-[12.5px] text-ink-4">Last changed by {check.updatedBy}</p>}
        </div>
      </details>
    </li>
  );
}

export function AssessmentChecks({ assessmentId, websiteId, checks, locked }: { assessmentId: string; websiteId: string; checks: Check[]; locked: boolean }) {
  const canAssess = useCan("assess");
  const [group, setGroup] = useState<Check["group"]>("Keyboard");
  const [show, setShow] = useState<"all" | "left" | "failed">("all");
  const list = checks.filter((check) => check.group === group && (show === "all" || (show === "left" ? !check.result : check.result === "FAIL")));
  const count = (name: Check["group"]) => {
    const own = checks.filter((check) => check.group === name);
    return `${own.filter((check) => check.result).length}/${own.length}`;
  };
  return (
    <Panel flush title="Checks">
      <div className="list-tools px-5 pb-3">
        <Segmented label="Kind of check" value={group} onChange={setGroup} options={(["Keyboard", "Screen reader", "WCAG"] as const).map((value) => ({ value, label: `${value} ${count(value)}` }))} />
        <Segmented label="Show checks" value={show} onChange={setShow} options={[{ value: "all", label: "All" }, { value: "left", label: "To do" }, { value: "failed", label: "Failed" }]} />
      </div>
      <ul className="checks">
        {list.map((check) => (
          <CheckRow key={check.key} assessmentId={assessmentId} websiteId={websiteId} check={check} locked={locked || !canAssess} />
        ))}
      </ul>
      {!list.length && <p className="panel-empty">{show === "failed" ? "Nothing failed here." : "Every check here has a result."}</p>}
    </Panel>
  );
}
