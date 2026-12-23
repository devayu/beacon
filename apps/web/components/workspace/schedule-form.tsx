"use client";

import { useState } from "react";
import { scheduleWebsite } from "@/app/actions/website";
import { CronSelector } from "@/components/cron-selector";
import { ActionForm, CheckField } from "@/components/kit/form";

type Page = { id: string; name: string; monitored: boolean; detail: string };

export function ScheduleForm({ websiteId, pages, frequency }: { websiteId: string; pages: Page[]; frequency?: string }) {
  const [chosen, setChosen] = useState(new Set(pages.filter((page) => page.monitored).map((page) => page.id)));
  if (!pages.length) return <p className="panel-empty">Add a page under Routes first.</p>;
  const all = chosen.size === pages.length;
  return (
    <ActionForm
      permission="edit"
      submit="Save schedule"
      saved="Schedule saved"
      action={(form) => {
        for (const id of chosen) form.append("pages", id);
        return scheduleWebsite(websiteId, form);
      }}
    >
      <fieldset className="check-set">
        <legend className="field-label">Pages</legend>
        {pages.length > 1 && <CheckField label="All pages" checked={all} onChange={(on) => setChosen(new Set(on ? pages.map((page) => page.id) : []))} />}
        <div className="page-checks">
          {pages.map((page) => (
            <CheckField
              key={page.id}
              label={page.name}
              hint={page.detail}
              checked={chosen.has(page.id)}
              onChange={(on) =>
                setChosen((now) => {
                  const next = new Set(now);
                  if (on) next.add(page.id);
                  else next.delete(page.id);
                  return next;
                })
              }
            />
          ))}
        </div>
      </fieldset>
      {chosen.size > 0 && (
        <div className="field">
          <span className="field-label">When</span>
          <CronSelector defaultValue={frequency} allowCustom />
          <small>All times are UTC. Pages with their own schedule take this one too.</small>
        </div>
      )}
    </ActionForm>
  );
}
