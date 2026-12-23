"use client";

import { useState } from "react";
import { Plus, Share2 } from "lucide-react";
import { createReport, scheduleReport, shareReport, stopSharing } from "@/app/actions/report";
import { Field } from "@/components/kit";
import { ActionButton, CopyField, FormDialog, SelectField } from "@/components/kit/form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Option = { value: string; label: string };
type Props = { kinds: (Option & { detail: string })[]; websites: Option[]; restricted: boolean };

function Subject({ kinds, websites, restricted }: Props) {
  const [kind, setKind] = useState("executive");
  const single = kind === "wcag" || restricted;
  const every = kind === "comparison";
  const options = [...(single ? [] : [{ value: "all", label: "Every website" }]), ...(every ? [] : websites)];
  return (
    <>
      <SelectField name="kind" label="Report" value={kind} onChange={setKind} options={kinds.filter((item) => !(restricted && item.value === "comparison"))} hint={kinds.find((item) => item.value === kind)?.detail} />
      <SelectField key={kind} name="website" label="Website" defaultValue={options[0]?.value} options={options} />
    </>
  );
}

export function NewReport(props: Props) {
  const [range, setRange] = useState("30");
  return (
    <FormDialog permission="report" trigger={<Button><Plus /> New report</Button>} title="New report" action={createReport} submit="Create report" saving="Creating…">
      <Subject {...props} />
      <SelectField name="range" label="Period" value={range} onChange={setRange} options={[{ value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }, { value: "365", label: "Last year" }, { value: "custom", label: "Choose dates" }]} />
      {range === "custom" && (
        <div className="form-row">
          <Field label="From"><Input type="date" name="from" required /></Field>
          <Field label="To"><Input type="date" name="to" required /></Field>
        </div>
      )}
      <Field label="Title"><Input name="title" maxLength={120} placeholder="Optional" autoComplete="off" /></Field>
    </FormDialog>
  );
}

export function NewSchedule(props: Props) {
  return (
    <FormDialog permission="report" trigger={<Button variant="secondary"><Plus /> Schedule</Button>} title="Schedule a report" action={scheduleReport} submit="Schedule report" saved="Report scheduled">
      <Subject {...props} />
      <SelectField name="frequency" label="Send" defaultValue="MONTHLY" options={[{ value: "WEEKLY", label: "Every Monday" }, { value: "MONTHLY", label: "On the 1st of the month" }]} />
      <Field label="To" hint="One address per line. They don’t need an account."><textarea name="emails" className="textarea" required rows={3} placeholder="client@example.com" /></Field>
    </FormDialog>
  );
}

export function ShareReport({ id, link, shared, expires }: { id: string; link: string | null; shared: boolean; expires: string | null }) {
  return (
    <>
      <FormDialog
        permission="report"
        trigger={<Button variant="secondary"><Share2 /> {shared ? "Shared" : "Share"}</Button>}
        title={shared ? "Shared report" : "Share this report"}
        detail={shared ? `Anyone with the link can read it until ${expires}. A new link turns the old one off.` : "Anyone with the link can read this report, and nothing else in your workspace."}
        action={(form) => shareReport(id, form)}
        submit={shared ? "Make a new link" : "Create link"}
        saved="Link ready. Open Share to copy it."
      >
        {link && <CopyField label="Report link" value={link} />}
        <SelectField name="days" label="Link works for" defaultValue="30" options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "365", label: "1 year" }]} />
        {shared && <ActionButton action={() => stopSharing(id)} done="Link turned off" variant="ghost" className="w-fit text-critical">Turn the link off</ActionButton>}
      </FormDialog>
    </>
  );
}
