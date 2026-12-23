import { vaultReady } from "@beacon/core/build/vault";
import { getEnvironments } from "@/app/dal/options";
import { getWebsite } from "@/app/dal/websites";
import { ScanTime } from "@/components/dashboard/scan-time";
import { Empty, Panel } from "@/components/kit";
import { EnvironmentDialog, EnvironmentMenu, ProfileDialog, ProfileMenu } from "@/components/workspace/environment-forms";
import { ScanWebsiteButton } from "@/components/workspace/scan-website";
import { host } from "@/lib/url";

export const metadata = { title: "Environments" };

const kinds = { PRODUCTION: "Production", STAGING: "Staging", DEVELOPMENT: "Development" };
const methods = { NONE: "Visitor, no sign-in", FORM: "Username and password", STEPS: "Custom steps", SESSION: "Imported session" };

export default async function EnvironmentsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [site, environments] = await Promise.all([getWebsite(id), getEnvironments(id)]);
  return (
    <>
      <Panel
        title="Environments"
        detail="Scan staging as well as production, and pages behind a sign-in. Use test accounts, never a real customer’s."
        action={<EnvironmentDialog websiteId={id} url={site.url} />}
      />
      {!vaultReady() && <p className="note">Credentials can’t be saved yet. Set BEACON_VAULT_KEY for the web app and the scanner, then restart both.</p>}
      {!environments.length && (
        <Empty title="No environments yet">Without one, Beacon scans the public site as a visitor.</Empty>
      )}
      {environments.map((environment) => (
        <Panel
          key={environment.id}
          title={
            <span className="flex flex-wrap items-center gap-3">
              {environment.name} <span className="tag">{kinds[environment.kind]}</span>
            </span>
          }
          detail={[
            host(environment.baseUrl),
            environment.approvedDomains.length > 1 && `${environment.approvedDomains.length} approved domains`,
            environment.hasHeaders && "custom headers",
            environment.hasVariables && "variables",
            environment.maskSelectors.length > 0 && "masked elements",
          ].filter(Boolean).join(" · ")}
          flush
          action={
            <span className="flex items-center gap-1">
              <ScanWebsiteButton id={id} environmentId={environment.id} pages={site.pages.length} label="Scan here" variant="secondary" />
              <EnvironmentMenu websiteId={id} environment={environment} />
            </span>
          }
        >
          <ul className="list">
            {environment.profiles.map((profile) => {
              const checking = profile.checkPending || profile.status === "CHECKING";
              return (
                <li key={profile.id}>
                  {checking ? (
                    <span className="spinner" aria-hidden />
                  ) : (
                    <i className="sev-dot" aria-hidden data-sev={profile.status === "VERIFIED" ? "OK" : profile.status === "FAILED" ? "CRITICAL" : ""} />
                  )}
                  <span className="grow">
                    <b>{profile.name}</b>
                    <small>
                      {methods[profile.method]}
                      {profile.used > 0 && ` · Used by ${profile.used} ${profile.used === 1 ? "page or journey" : "pages and journeys"}`}
                    </small>
                    {profile.status === "FAILED" && profile.error && <small className="text-critical!">{profile.error}</small>}
                  </span>
                  <span className="text-end text-[13.5px] text-ink-3">
                    {checking ? "Signing in…" : profile.method === "NONE" ? "Ready" : { VERIFIED: "Verified", FAILED: "Sign-in failed", REVOKED: "Revoked", UNVERIFIED: "Not verified", CHECKING: "" }[profile.status]}
                    {!checking && profile.checkedAt && profile.method !== "NONE" && (
                      <small><ScanTime date={profile.checkedAt} /></small>
                    )}
                  </span>
                  <ProfileMenu environment={environment} profile={profile} />
                </li>
              );
            })}
            <li>
              <ProfileDialog environment={environment} />
            </li>
          </ul>
        </Panel>
      ))}
    </>
  );
}
