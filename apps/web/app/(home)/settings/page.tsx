import { prisma } from "@beacon/db";
import { deleteWorkspace, updateAccount, updateBranding, updateWorkspace } from "@/app/actions/workspace";
import { Field, PageHead, Panel } from "@/components/kit";
import { ActionForm, Can, CheckField, FormDialog, SelectField } from "@/components/kit/form";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Pager } from "@/components/workspace/pager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getWorkspace } from "@/lib/workspace";

export const metadata = { title: "Settings" };
const size = 20;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const [query, workspace] = await Promise.all([searchParams, getWorkspace()]);
  const { organization, user, limits } = workspace;
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(query.p)) || 1));
  const where = { organizationId: organization.id };
  const [events, total] = workspace.can("admin")
    ? await Promise.all([prisma.auditEvent.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * size, take: size }), prisma.auditEvent.count({ where })])
    : [[], 0];
  return (
    <div className="ws-page">
      <PageHead title="Settings" detail={"For " + organization.name} />
      <Panel title="Workspace">
        <ActionForm action={updateWorkspace} permission="admin" saved="Workspace saved">
          <div className="form-row">
            <Field label="Name"><Input name="name" required maxLength={60} defaultValue={organization.name} autoComplete="organization" /></Field>
            <SelectField
              name="retentionDays"
              label="Keep scans for"
              defaultValue={String(organization.retentionDays ?? "forever")}
              options={[{ value: "forever", label: "As long as the workspace exists" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }, { value: "180", label: "180 days" }, { value: "365", label: "1 year" }, { value: "730", label: "2 years" }]}
              hint="Older scans and captures are deleted for good. Each page’s latest scan and baseline always stay."
            />
          </div>
        </ActionForm>
      </Panel>
      <Panel title="Report branding" detail={limits.whiteLabel ? "Replaces Beacon’s name on reports you share." : "Put your name and logo on reports. Included in the Team plan."}>
        <ActionForm action={updateBranding} permission="admin" saved="Branding saved" variant="secondary">
          <fieldset disabled={!limits.whiteLabel} className="form">
            <div className="form-row">
              <Field label="Name on reports"><Input name="brandName" maxLength={80} defaultValue={organization.brandName ?? ""} placeholder={organization.name} autoComplete="off" /></Field>
              <Field label="Website"><Input name="brandWebsite" defaultValue={organization.brandWebsite ?? ""} placeholder="https://example.com" inputMode="url" autoComplete="off" /></Field>
            </div>
            <div className="form-row">
              <Field label="Colour" hint="Used for the bar beside your name."><Input name="brandColor" defaultValue={organization.brandColor ?? ""} placeholder="Hex value, like 1f6feb with a #" autoComplete="off" spellCheck={false} /></Field>
              <Field label="Logo" hint="PNG, JPEG or WebP under 300 KB."><Input name="logo" type="file" accept="image/png,image/jpeg,image/webp" /></Field>
            </div>
            {organization.brandLogoId && (
              <div className="flex flex-wrap items-center gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element -- uploaded logo */}
                <img src={"/api/files/" + organization.brandLogoId} alt="Current logo" className="max-h-10 max-w-40" />
                <CheckField name="removeLogo" label="Remove the logo" />
              </div>
            )}
          </fieldset>
        </ActionForm>
      </Panel>
      <Panel title="Your account" detail={user.email}>
        <ActionForm action={updateAccount} saved="Name saved" variant="secondary">
          <Field label="Your name" className="max-w-[340px]"><Input name="name" required maxLength={60} defaultValue={user.name} autoComplete="name" /></Field>
        </ActionForm>
      </Panel>
      <Can permission="admin">
        <Panel title="Activity" detail="Who changed what. Kept as long as the workspace." flush id="activity">
          {events.length ? (
            <ul className="list">
              {events.map((event) => (
                <li key={event.id}>
                  <span className="grow"><b>{event.action}</b><small>{event.target}</small></span>
                  <span className="text-end text-[13.5px] text-ink-3">{event.actor}<small><ScanTime date={event.createdAt} /></small></span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="panel-empty">Nothing yet.</p>
          )}
        </Panel>
        <Pager page={page} pages={Math.ceil(total / size)} query={query} label="Activity pages" />
      </Can>
      <Can permission="billing">
        <Panel title="Delete workspace" detail="Only possible when it has no websites and you own another workspace.">
          <FormDialog trigger={<Button variant="destructive">Delete workspace</Button>} title="Delete this workspace?" detail={`Members, integrations, API keys, reports and activity are deleted. Type ${organization.name} to confirm.`} action={deleteWorkspace} submit="Delete workspace" saving="Deleting…">
            <Field label="Workspace name"><Input name="confirmation" required autoComplete="off" /></Field>
          </FormDialog>
        </Panel>
      </Can>
    </div>
  );
}
