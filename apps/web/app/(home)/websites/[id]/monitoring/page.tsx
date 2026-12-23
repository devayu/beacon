import { prisma } from "@beacon/db";
import { updateAlerts } from "@/app/actions/website";
import { getWebsite } from "@/app/dal/websites";
import { Field, MoreLink, Panel } from "@/components/kit";
import { ActionForm, CheckField, SelectField } from "@/components/kit/form";
import { PauseMonitoring } from "@/components/workspace/pause-monitoring";
import { ScheduleForm } from "@/components/workspace/schedule-form";
import { Input } from "@/components/ui/input";
import { describeCron } from "@/lib/cron";
import { pagePath } from "@/lib/url";
import { getWorkspace } from "@/lib/workspace";

export const metadata = { title: "Monitoring" };

export default async function MonitoringPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [site, workspace] = await Promise.all([getWebsite(id), getWorkspace()]);
  const [rule, slack, journeys] = await Promise.all([
    prisma.alertRule.findUnique({ where: { projectId: id } }),
    prisma.integration.count({ where: { organizationId: workspace.organization.id, kind: "SLACK", enabled: true, OR: [{ projectId: null }, { projectId: id }] } }),
    prisma.journey.findMany({ where: { projectId: id, nextRunAt: { not: null } }, select: { id: true, name: true, frequency: true, nextRunAt: true } }),
  ]);
  const active = site.pages.filter((page) => page.status === "ACTIVE");
  const monitored = active.filter((page) => page.nextScanAt);
  const upcoming = [
    ...monitored.map((page) => ({ key: page.id, name: pagePath(page.name, page.url), at: page.nextScanAt!, detail: describeCron(page.frequency) })),
    ...journeys.map((journey) => ({ key: journey.id, name: journey.name + " (journey)", at: journey.nextRunAt!, detail: describeCron(journey.frequency!) })),
  ].sort((a, b) => a.at.getTime() - b.at.getTime());
  const mailReady = !!(process.env.RESEND_API_KEY && process.env.BEACON_EMAIL_FROM);
  return (
    <>
      <Panel
        title="Schedule"
        detail={site.monitoringPaused ? "Monitoring is paused. Nothing runs until you resume it." : "Scan the chosen pages on their own, so problems show up without anyone looking."}
        action={<PauseMonitoring id={id} paused={site.monitoringPaused} />}
      >
        <ScheduleForm websiteId={id} frequency={monitored[0]?.frequency} pages={active.toSorted((a, b) => a.url.localeCompare(b.url, "en", { numeric: true })).map((page) => ({ id: page.id, name: pagePath(page.name, page.url), monitored: !!page.nextScanAt, detail: page.nextScanAt ? describeCron(page.frequency) : "Not monitored" }))} />
      </Panel>
      {upcoming.length > 0 && !site.monitoringPaused && (
        <Panel title="Next up" flush>
          <ul className="list">
            {upcoming.slice(0, 6).map((item) => (
              <li key={item.key}>
                <span className="grow"><b>{item.name}</b><small>{item.detail}</small></span>
                <span className="text-[13.5px] text-ink-3">{item.at.toISOString().slice(0, 16).replace("T", " ")} UTC</span>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="Alerts" detail="Sent when something changes, never for issues you already know about." action={<MoreLink href="/integrations">{slack ? "Slack is connected" : "Connect Slack"}</MoreLink>}>
        <ActionForm action={updateAlerts.bind(null, id)} permission="edit" variant="secondary" submit="Save alerts" saved="Alerts saved">
          <fieldset className="check-set">
            <legend className="field-label">Tell us about</legend>
            <CheckField name="newCritical" label="New critical and serious issues" defaultChecked={rule?.newCritical ?? true} />
            <CheckField name="regressions" label="Fixed issues that come back" defaultChecked={rule?.regressions ?? true} />
            <CheckField name="scanFailures" label="Scans that fail or can’t sign in" defaultChecked={rule?.scanFailures ?? true} />
          </fieldset>
          <div className="form-row">
            <Field label="Score drops by" hint="Points in one scan. Leave empty to turn off."><Input name="scoreDrop" type="number" min={1} max={100} defaultValue={rule ? (rule.scoreDrop ?? "") : 10} /></Field>
            <Field label="Score falls below" hint="Leave empty to turn off."><Input name="minScore" type="number" min={1} max={100} defaultValue={rule?.minScore ?? ""} placeholder="80" /></Field>
          </div>
          <Field label="Email" hint={mailReady ? "One address per line, up to 20." : "Email isn’t set up on this Beacon yet. Slack and webhooks work without it."}>
            <textarea name="emails" className="textarea" rows={2} defaultValue={rule?.emails.join("\n")} placeholder="team@example.com" />
          </Field>
          <SelectField name="frequency" label="Send" defaultValue={rule?.frequency ?? "IMMEDIATE"} options={[{ value: "IMMEDIATE", label: "Right away" }, { value: "DAILY", label: "Once a day" }, { value: "WEEKLY", label: "Once a week" }]} />
        </ActionForm>
      </Panel>
    </>
  );
}
