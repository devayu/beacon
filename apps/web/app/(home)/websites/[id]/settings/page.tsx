import { defaultGate, gateSchema, isStandard, standards, viewports } from "@beacon/core";
import { setArchived, updateGate, updateScanRules, updateWebsite, verifyDomain } from "@/app/actions/website";
import { getWebsite, getWebsites } from "@/app/dal/websites";
import { Field, Panel } from "@/components/kit";
import { ActionButton, ActionForm, CheckField, CopyField, SelectField } from "@/components/kit/form";
import { DeleteWebsiteButton } from "@/components/workspace/manage-actions";
import { Input } from "@/components/ui/input";

export const metadata = { title: "Website settings" };

export default async function WebsiteSettings({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [site, all] = await Promise.all([getWebsite(id), getWebsites()]);
  const gate = gateSchema.safeParse(site.gate).data ?? defaultGate;
  const clients = [...new Set(all.flatMap((item) => item.client ?? []))];
  const limit = (key: "critical" | "serious" | "moderate" | "minor", label: string) => (
    <Field label={label}><Input name={key} type="number" min={0} defaultValue={gate[key] ?? ""} placeholder="Any number" /></Field>
  );
  return (
    <>
      <Panel title="Details">
        <ActionForm action={updateWebsite.bind(null, id)} permission="edit" saved="Website saved">
          <div className="form-row">
            <Field label="Name"><Input name="name" maxLength={80} defaultValue={site.name ?? ""} placeholder={site.host} autoComplete="off" /></Field>
            <Field label="Client" hint="Groups websites on the Websites page.">
              <Input name="client" maxLength={80} defaultValue={site.client ?? ""} list="clients" placeholder="Optional" autoComplete="off" />
              <datalist id="clients">{clients.map((client) => <option key={client} value={client} />)}</datalist>
            </Field>
          </div>
          <Field label="Target score" className="max-w-[220px]"><Input name="targetScore" type="number" min={1} max={100} defaultValue={site.targetScore ?? ""} placeholder="90" /></Field>
        </ActionForm>
      </Panel>
      <Panel title="Scan rules" detail="Applies to every page. A change starts a new comparison, because results from different rules can’t be compared.">
        <ActionForm action={updateScanRules.bind(null, id)} permission="edit" saved="Scan rules saved" variant="secondary">
          <SelectField name="standard" label="Standard" defaultValue={isStandard(site.standard) ? site.standard : "wcag22-aa"} options={Object.entries(standards).map(([value, { name }]) => ({ value, label: name }))} />
          <fieldset className="check-set">
            <legend className="field-label">Screen sizes</legend>
            {Object.entries(viewports).map(([value, size]) => (
              <CheckField key={value} name="viewports" value={value} label={`${size.name}, ${size.width} by ${size.height}`} defaultChecked={site.viewports.includes(value)} />
            ))}
          </fieldset>
          <CheckField name="scanStates" label="Test hidden states" hint="Opens menus, tabs, accordions and dialogs, and presses buttons while a screen reader listens. Forms are never sent." defaultChecked={site.scanStates} />
          <Field label="Pages to skip" hint="One pattern per line. Beacon won’t add or scan these."><textarea name="excludePaths" className="textarea mono" rows={3} defaultValue={site.excludePaths.join("\n")} placeholder={"/admin/*\n/logout"} spellCheck={false} /></Field>
          <Field label="Elements to skip" hint="CSS selectors, one per line. For third-party widgets you can’t change."><textarea name="excludeSelectors" className="textarea mono" rows={3} defaultValue={site.excludeSelectors.join("\n")} placeholder="#chat-widget" spellCheck={false} /></Field>
          <Field label="Rules to turn off" hint="One rule name per line."><textarea name="disabledRules" className="textarea mono" rows={2} defaultValue={site.disabledRules.join("\n")} placeholder="region" spellCheck={false} /></Field>
        </ActionForm>
      </Panel>
      <Panel title="Quality gate" detail="How many new findings a CI run may add before it fails. Existing issues never fail a build. Leave a box empty to allow any number.">
        <ActionForm action={updateGate.bind(null, id)} permission="edit" saved="Quality gate saved" variant="secondary">
          <div className="form-four">
            {limit("critical", "New critical")}
            {limit("serious", "New serious")}
            {limit("moderate", "New moderate")}
            {limit("minor", "New minor")}
          </div>
          <Field label="Lowest score allowed" className="max-w-[220px]"><Input name="minScore" type="number" min={0} max={100} defaultValue={gate.minScore ?? ""} placeholder="Any score" /></Field>
        </ActionForm>
      </Panel>
      <Panel title="Ownership" detail="Proves this domain is yours.">
        {site.verifiedAt ? (
          <p className="note">Verified on {site.verifiedAt.toISOString().slice(0, 10)}.</p>
        ) : site.verifyToken ? (
          <div className="stack">
            <p className="text-sm text-ink-2">Add this as a TXT record on {site.host.replace(/:\d+$/, "")}, or put it alone in a file at /.well-known/beacon.txt.</p>
            <CopyField label="Verification value" value={site.verifyToken} />
            <ActionButton permission="edit" className="w-fit" action={verifyDomain.bind(null, id)} done="Checked">Check now</ActionButton>
          </div>
        ) : (
          <ActionButton permission="edit" action={verifyDomain.bind(null, id)}>Verify ownership</ActionButton>
        )}
      </Panel>
      <Panel title={site.archivedAt ? "Archived" : "Archive or delete"} detail={site.archivedAt ? "Nothing is scanned. The history is still here." : "Archiving stops scans and keeps the history. Deleting removes everything."}>
        <div className="flex flex-wrap gap-2">
          {site.archivedAt ? (
            <ActionButton permission="edit" action={setArchived.bind(null, id, false)} done="Website restored">Restore website</ActionButton>
          ) : (
            <ActionButton permission="edit" action={setArchived.bind(null, id, true)} done="Website archived" confirm={{ title: `Archive ${site.title}?`, detail: "Scans, journeys and alerts stop. You can restore it later.", submit: "Archive" }}>Archive website</ActionButton>
          )}
          <DeleteWebsiteButton id={id} name={site.title} count={site.pages.length + site.archivedPages.length} />
        </div>
      </Panel>
    </>
  );
}
