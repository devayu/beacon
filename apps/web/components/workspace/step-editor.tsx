"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, ClipboardPaste, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { actionNames, looksRisky, maxSteps, type Step, type StepAction } from "@beacon/core";
import { readRecording } from "@/app/actions/journey";
import { Field } from "@/components/kit";
import { CheckField, SelectField, useAction } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

type Draft = { id: string; action: StepAction; label: string; target?: string; value?: string; onlyIf?: string; optional?: boolean; allow?: boolean };

const needsTarget = (action: StepAction) => ["click", "fill", "select", "check", "hover", "waitFor"].includes(action);
const valueLabels: Partial<Record<StepAction, [string, string]>> = {
  goto: ["Path", "/cart"],
  fill: ["Text", "{{EMAIL}}"],
  select: ["Option", "India"],
  press: ["Key", "Enter"],
  waitForUrl: ["Address contains", "/checkout"],
};

/** A list of allowed actions. There's no way to enter code. */
export function StepEditor({ name, defaultValue, signIn }: { name: string; defaultValue: Step[]; signIn?: boolean }) {
  const [steps, setSteps] = useState<Draft[]>(defaultValue.length ? (defaultValue as Draft[]) : signIn ? [] : [{ id: "s1", action: "scan", label: "Start" }]);
  const change = (index: number, next: Partial<Draft>) => setSteps((all) => all.map((step, i) => (i === index ? { ...step, ...next } : step)));
  const move = (index: number, by: number) =>
    setSteps((all) => {
      const next = [...all];
      const [step] = next.splice(index, 1);
      next.splice(index + by, 0, step!);
      return next;
    });
  const add = (action: StepAction) => setSteps((all) => [...all, { id: "s" + (Math.max(0, ...all.map((step) => Number(step.id.slice(1)) || 0)) + 1), action, label: "" }]);
  // Only send what the action uses, so a changed action leaves nothing behind.
  const clean = steps.map(({ id, action, label, target, value, onlyIf, optional, allow }) => ({
    id, action, label,
    ...(needsTarget(action) ? { target: target ?? "" } : {}),
    ...(valueLabels[action] ? { value: value ?? "" } : {}),
    ...(onlyIf ? { onlyIf } : {}),
    ...(optional ? { optional } : {}),
    ...(action === "click" && allow ? { allow } : {}),
  }));
  const actions = Object.entries(actionNames).filter(([action]) => !signIn || action !== "scan");
  return (
    <div className="stack">
      <input type="hidden" name={name} value={JSON.stringify(clean)} />
      <ol className="steps">
        {steps.map((step, index) => {
          const value = valueLabels[step.action];
          const title = `Step ${index + 1}`;
          return (
            <li key={step.id} className="step well" aria-label={title} data-scan={step.action === "scan"}>
              <header>
                <span className="mono text-ink-3">{index + 1}</span>
                <SelectField hideLabel label={title + " action"} value={step.action} options={actions.map(([value, label]) => ({ value, label }))} onChange={(action) => change(index, { action: action as StepAction })} />
                <span className="ms-auto flex">
                  <button type="button" className="icon-action" aria-label={`Move step ${index + 1} up`} disabled={!index} onClick={() => move(index, -1)}><ArrowUp /></button>
                  <button type="button" className="icon-action" aria-label={`Move step ${index + 1} down`} disabled={index === steps.length - 1} onClick={() => move(index, 1)}><ArrowDown /></button>
                  <button type="button" className="icon-action" aria-label={`Remove step ${index + 1}`} onClick={() => setSteps((all) => all.filter((_, i) => i !== index))}><X /></button>
                </span>
              </header>
              <div className="form-row">
                {needsTarget(step.action) && (
                  <Field label="Element"><Input value={step.target ?? ""} onChange={(event) => change(index, { target: event.target.value })} placeholder="text=Add to cart" spellCheck={false} autoComplete="off" /></Field>
                )}
                {value && <Field label={value[0]}><Input value={step.value ?? ""} onChange={(event) => change(index, { value: event.target.value })} placeholder={value[1]} spellCheck={false} autoComplete="off" /></Field>}
                {step.action === "scan" && <Field label="Name"><Input value={step.label} onChange={(event) => change(index, { label: event.target.value })} placeholder="Cart open" maxLength={120} autoComplete="off" /></Field>}
              </div>
              {step.action === "click" && looksRisky(step.target ?? "") && (
                <CheckField label="This click may change data. Allow it" hint="Beacon blocks buttons like Pay or Delete unless you allow the step." checked={!!step.allow} onChange={(allow) => change(index, { allow })} />
              )}
              {step.action !== "scan" && (
                <details className="more-fields">
                  <summary>Conditions</summary>
                  <div className="stack mt-3">
                    <Field label="Name in the report"><Input value={step.label} onChange={(event) => change(index, { label: event.target.value })} placeholder="Open the cart" maxLength={120} autoComplete="off" /></Field>
                    <Field label="Only if this element is on the page"><Input value={step.onlyIf ?? ""} onChange={(event) => change(index, { onlyIf: event.target.value })} placeholder="#cookie-banner" spellCheck={false} autoComplete="off" /></Field>
                    <CheckField label="Carry on if this step fails" checked={!!step.optional} onChange={(optional) => change(index, { optional })} />
                    {step.action === "click" && !looksRisky(step.target ?? "") && (
                      <CheckField label="May change data" hint="Needed when the button says something like Pay, even if the selector doesn’t." checked={!!step.allow} onChange={(allow) => change(index, { allow })} />
                    )}
                  </div>
                </details>
              )}
            </li>
          );
        })}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="secondary" disabled={steps.length >= maxSteps} onClick={() => add("click")}><Plus /> Add step</Button>
        {!signIn && <Button type="button" variant="secondary" disabled={steps.length >= maxSteps} onClick={() => add("scan")}><Plus /> Add scan</Button>}
        <ImportSteps signIn={signIn} onImport={(imported) => setSteps(imported as Draft[])} />
      </div>
    </div>
  );
}

function ImportSteps({ onImport, signIn }: { onImport: (steps: Step[]) => void; signIn?: boolean }) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState("");
  const { pending, error, setError, run } = useAction();
  return (
    <Dialog open={open} onOpenChange={(next) => (setOpen(next), setError(null))}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost"><ClipboardPaste /> Paste a recording</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[560px]">
        <DialogHeader>
          <DialogTitle>Paste a recording</DialogTitle>
          <DialogDescription>
            In Chrome, open DevTools, Recorder, record the flow and export it as JSON. A script from Playwright codegen works too. Beacon reads the steps and never runs the script. This replaces the steps you have.
          </DialogDescription>
        </DialogHeader>
        <label className="field">
          <span className="field-label">Recording</span>
          <textarea className="textarea mono" rows={9} value={source} onChange={(event) => setSource(event.target.value)} spellCheck={false} placeholder="await page.goto('/');" />
        </label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <DialogFooter>
          <Button
            type="button"
            disabled={pending || !source.trim()}
            onClick={() =>
              run(async () => {
                const result = await readRecording(source);
                if ("error" in result) return result;
                const steps = signIn ? result.steps.filter((step) => step.action !== "scan") : result.steps;
                onImport(steps);
                setOpen(false);
                setSource("");
                toast.success(`${steps.length} steps read${result.skipped.length ? `, ${result.skipped.length} skipped` : ""}`, result.skipped.length ? { description: result.skipped.slice(0, 3).join("; ") } : undefined);
                return { error: null };
              })
            }
          >
            {pending ? "Reading…" : "Use these steps"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
