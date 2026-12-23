"use client";

import { useState } from "react";
import { viewports, type Step } from "@beacon/core";
import { saveJourney } from "@/app/actions/journey";
import { CronSelector } from "@/components/cron-selector";
import { Field, Panel } from "@/components/kit";
import { ActionForm, CheckField, SelectField } from "@/components/kit/form";
import { Input } from "@/components/ui/input";
import { StepEditor } from "./step-editor";

export function JourneyForm({
  websiteId,
  url,
  journey,
  environments,
}: {
  websiteId: string;
  url: string;
  journey?: { id: string; name: string; startUrl: string; steps: Step[]; viewport: string; frequency: string | null; environmentId: string | null; profileId: string | null };
  environments: { id: string; name: string; baseUrl: string; profiles: { value: string; label: string }[] }[];
}) {
  const [environment, setEnvironment] = useState(journey?.environmentId ?? "none");
  const [scheduled, setScheduled] = useState(!!journey?.frequency);
  const chosen = environments.find((item) => item.id === environment);
  return (
    <ActionForm
      permission="edit"
      submit={journey ? "Save journey" : "Create journey"}
      saved={journey ? "Journey saved" : "Journey created"}
      action={(form) => {
        if (environment !== "none") form.set("environmentId", environment);
        if (form.get("profileId") === "none") form.delete("profileId");
        if (scheduled) form.set("scheduled", "on");
        return saveJourney(websiteId, journey?.id ?? null, form);
      }}
    >
      <Panel title="Start">
        <div className="form">
          <div className="form-row">
            <Field label="Name"><Input name="name" required maxLength={80} defaultValue={journey?.name} placeholder="Checkout" autoComplete="off" /></Field>
            <SelectField name="viewport" label="Screen size" defaultValue={journey?.viewport ?? "desktop"} options={Object.entries(viewports).map(([value, { name }]) => ({ value, label: name }))} />
          </div>
          {environments.length > 0 && (
            <div className="form-row">
              <SelectField label="Environment" value={environment} onChange={setEnvironment} options={[{ value: "none", label: "The public site" }, ...environments.map((item) => ({ value: item.id, label: item.name }))]} />
              {chosen && chosen.profiles.length > 0 && (
                <SelectField key={environment} name="profileId" label="Test profile" defaultValue={chosen.profiles.some((item) => item.value === journey?.profileId) ? journey!.profileId! : "none"} options={[{ value: "none", label: "None, a visitor" }, ...chosen.profiles]} />
              )}
            </div>
          )}
          <Field label="Start address"><Input key={environment} name="startUrl" required defaultValue={journey && environment === (journey.environmentId ?? "none") ? journey.startUrl : (chosen?.baseUrl ?? url)} inputMode="url" spellCheck={false} autoComplete="off" /></Field>
        </div>
      </Panel>
      <Panel title="Steps" detail="Beacon scans only at “Scan this state”. For an element, type the words it shows or a CSS selector. text=, label=, role= and testid= work too.">
        <StepEditor name="steps" defaultValue={journey?.steps ?? []} />
      </Panel>
      <Panel title="Schedule">
        <div className="form">
          <CheckField label="Run on a schedule" hint="All times are UTC." checked={scheduled} onChange={setScheduled} />
          {scheduled && <CronSelector defaultValue={journey?.frequency ?? undefined} allowCustom />}
        </div>
      </Panel>
    </ActionForm>
  );
}
