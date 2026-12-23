import { KeyRound } from "lucide-react";
import { vaultReady } from "@beacon/core/build/vault";
import { appUrl, prisma, webhookEvents } from "@beacon/db";
import { removeIntegration, revokeApiKey, setIntegrationEnabled, testIntegration } from "@/app/actions/integration";
import { getWebsiteOptions } from "@/app/dal/options";
import { ScanTime } from "@/components/dashboard/scan-time";
import { PageHead, Panel } from "@/components/kit";
import { ActionButton, Can } from "@/components/kit/form";
import { AddIntegration, NewApiKey } from "@/components/workspace/integration-forms";
import { getWorkspace } from "@/lib/workspace";

export const metadata = { title: "Integrations" };

const kinds = [
  { kind: "SLACK", name: "Slack", detail: "Alerts in a channel." },
  { kind: "WEBHOOK", name: "Webhook", detail: "Signed events for your own systems." },
  { kind: "GITHUB", name: "GitHub", detail: "Issues, and a check on each commit." },
  { kind: "GITLAB", name: "GitLab", detail: "Issues, and a status on each commit." },
  { kind: "JIRA", name: "Jira", detail: "Tickets that close when a scan proves the fix." },
  { kind: "LINEAR", name: "Linear", detail: "Tickets that close when a scan proves the fix." },
] as const;

export default async function IntegrationsPage() {
  const workspace = await getWorkspace();
  const organizationId = workspace.organization.id;
  const scope = workspace.restricted ? { projectId: { in: (await getWebsiteOptions()).map((site) => site.value) } } : {};
  const [rows, keys, websites] = await Promise.all([
    prisma.integration.findMany({ where: { organizationId, ...scope }, orderBy: { createdAt: "asc" }, select: { id: true, kind: true, name: true, projectId: true, enabled: true, lastError: true, lastUsedAt: true, events: true } }),
    prisma.apiKey.findMany({ where: { organizationId, ...scope }, orderBy: { createdAt: "desc" } }),
    getWebsiteOptions(),
  ]);
  const names = new Map(websites.map((site) => [site.value, site.label]));
  const where = (id: string | null) => (id ? (names.get(id) ?? "One website") : "Every website");
  const canManage = workspace.can("secrets");
  return (
    <div className="ws-page">
      <PageHead title="Integrations" detail="Send what Beacon finds to where your team already works." />
      {!vaultReady() && <p className="note">Tokens can’t be saved yet. Set BEACON_VAULT_KEY for the web app and the scanner, then restart both.</p>}
      <ul className="tile-grid">
        {kinds.map(({ kind, name, detail }) => {
          const own = rows.filter((row) => row.kind === kind);
          return (
            <li key={kind} className="tile surface">
              <div>
                <h2>{name}</h2>
                <p>{detail}</p>
              </div>
              {own.length > 0 && <span className="tag w-fit">{own.length} connected</span>}
              <AddIntegration kind={kind} name={name} websites={websites} events={Object.entries(webhookEvents).map(([value, label]) => ({ value, label }))} restricted={workspace.restricted} />
            </li>
          );
        })}
      </ul>
      {rows.length > 0 && (
        <Panel title="Connected" flush>
          <ul className="list">
            {rows.map((row) => (
              <li key={row.id}>
                <i className="sev-dot" aria-hidden data-sev={!row.enabled ? "" : row.lastError ? "CRITICAL" : "OK"} />
                <span className="grow">
                  <b>{row.name}</b>
                  <small>
                    {where(row.projectId)}
                    {!row.enabled ? " · Turned off" : row.lastUsedAt ? <> · Used <ScanTime date={row.lastUsedAt} /></> : " · Not used yet"}
                  </small>
                  {row.enabled && row.lastError && <small className="text-critical!">{row.lastError}</small>}
                </span>
                {canManage && (
                  <span className="flex flex-wrap items-center gap-1">
                    {row.enabled && (row.kind === "SLACK" || row.kind === "WEBHOOK") && <ActionButton variant="ghost" action={testIntegration.bind(null, row.id)} done="Test sent. It arrives in a few seconds.">Send test</ActionButton>}
                    <ActionButton variant="ghost" action={setIntegrationEnabled.bind(null, row.id, !row.enabled)}>{row.enabled ? "Turn off" : "Turn on"}</ActionButton>
                    <ActionButton variant="ghost" className="text-critical" action={removeIntegration.bind(null, row.id)} done="Integration removed" confirm={{ title: `Remove ${row.name}?`, detail: "Beacon deletes the token and stops sending. Tickets already created stay where they are, but Beacon forgets their links.", submit: "Remove" }}>Remove</ActionButton>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <Panel title="API keys" detail="For CI and your own scripts. A key can start scans and read results, for one website or all of them." flush action={<NewApiKey websites={websites} restricted={workspace.restricted} />}>
        {keys.length ? (
          <ul className="list">
            {keys.map((key) => (
              <li key={key.id}>
                <KeyRound size={16} className="text-ink-4" aria-hidden />
                <span className="grow">
                  <b>{key.name}</b>
                  <small>Ends in {key.hint} · {key.readOnly ? "Read only" : "Read and scan"} · {where(key.projectId)} · {key.lastUsedAt ? <>Used <ScanTime date={key.lastUsedAt} /></> : "Never used"}</small>
                </span>
                <Can permission="secrets">
                  <ActionButton variant="ghost" className="text-critical" action={revokeApiKey.bind(null, key.id)} done="API key revoked" confirm={{ title: `Revoke ${key.name}?`, detail: "Anything using this key stops working right away.", submit: "Revoke key" }}>Revoke</ActionButton>
                </Can>
              </li>
            ))}
          </ul>
        ) : (
          <p className="panel-empty">No keys yet.</p>
        )}
      </Panel>
      <Panel title="Use it in CI" detail="Scans your preview deployment and fails the build only when it adds problems.">
        <pre className="code well"><code>{`# .github/workflows/accessibility.yml
- run: |
    curl -fsSL "$BEACON_URL/beacon.mjs" -o beacon.mjs
    node beacon.mjs scan --website example.com --base-url "$PREVIEW_URL"
  env:
    BEACON_API_KEY: \${{ secrets.BEACON_API_KEY }}
    BEACON_URL: ${appUrl()}`}</code></pre>
        <p className="mt-3 text-[13.5px] text-ink-3">The preview’s host must be an approved domain of one of the website’s environments. The limits are the website’s quality gate.</p>
      </Panel>
    </div>
  );
}
