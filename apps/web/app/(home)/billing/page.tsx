import { plans, type Plan } from "@beacon/core";
import { prisma } from "@beacon/db";
import { openPortal, startCheckout } from "@/app/actions/billing";
import { PageHead, Panel } from "@/components/kit";
import { ActionButton } from "@/components/kit/form";
import { billingReady } from "@/lib/billing";
import { getWorkspace } from "@/lib/workspace";

export const metadata = { title: "Billing" };

const amount = (value: number | null) => (value === null ? "No limit" : value.toLocaleString("en"));
const features: [string, (plan: (typeof plans)[Plan]) => string][] = [
  ["Pages", (plan) => amount(plan.pages)],
  ["People", (plan) => amount(plan.members)],
  ["Monitored pages", (plan) => amount(plan.scheduled)],
  ["Journeys and sign-in", (plan) => (plan.journeys ? "Yes" : "No")],
  ["API scans a month", (plan) => amount(plan.ci)],
  ["Exports", (plan) => plan.exports.map((name) => name.toUpperCase()).join(", ")],
  ["Your branding on reports", (plan) => (plan.whiteLabel ? "Yes" : "No")],
];

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const [{ done }, workspace] = await Promise.all([searchParams, getWorkspace()]);
  const { organization, limits } = workspace;
  const project = { organizationId: organization.id };
  const month = new Date();
  month.setUTCDate(1);
  month.setUTCHours(0, 0, 0, 0);
  const [pages, members, scheduled, scans, ci] = await Promise.all([
    prisma.route.count({ where: { project, status: { not: "ARCHIVED" } } }),
    prisma.member.count({ where: { organizationId: organization.id } }),
    prisma.route.count({ where: { project, nextScanAt: { not: null } } }),
    prisma.scanJob.count({ where: { route: { project }, createdAt: { gte: month } } }),
    prisma.scanJob.count({ where: { route: { project }, createdAt: { gte: month }, trigger: { in: ["API", "DEPLOY"] } } }),
  ]);
  const usage = [
    { label: "Pages", used: pages, limit: limits.pages },
    { label: "People", used: members, limit: limits.members },
    { label: "Monitored pages", used: scheduled, limit: limits.scheduled },
    { label: "API scans this month", used: ci, limit: limits.ci },
    { label: "Scans this month", used: scans, limit: null },
  ];
  return (
    <div className="ws-page">
      <PageHead title="Billing" detail={billingReady ? `${organization.name} is on the ${plans[organization.plan].name} plan.` : "Plans and payment for this workspace."} />
      {done && <p className="note" role="status">Payment received. The plan changes here within a minute.</p>}
      {!billingReady && <p className="note">Billing isn’t set up on this Beacon, so every feature is on and nothing is limited. To sell plans, add the Stripe keys listed in the README.</p>}
      <Panel
        title="Usage"
        action={organization.stripeCustomerId && <ActionButton permission="billing" action={openPortal}>Manage payment</ActionButton>}
        detail={billingReady && organization.planRenewsAt ? `${organization.planEnding ? "Ends" : "Renews"} on ${organization.planRenewsAt.toISOString().slice(0, 10)}.` : undefined}
      >
        <ul className="usage">
          {usage.map(({ label, used, limit }) => (
            <li key={label}>
              <span>{label}</span>
              <b className="mono">{used.toLocaleString("en")}{limit !== null && ` of ${limit.toLocaleString("en")}`}</b>
              {limit !== null && <span className="bar-track" aria-hidden><i data-sev={used >= limit ? "SERIOUS" : undefined} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></span>}
            </li>
          ))}
        </ul>
      </Panel>
      <Panel title="Plans" flush>
        <div className="table-wrap">
          <table className="data-table plans">
            <thead>
              <tr>
                <th scope="col"><span className="sr-only">Feature</span></th>
                {Object.entries(plans).map(([key, plan]) => <th key={key} scope="col"><b>{plan.name}</b><small>{billingReady && organization.plan === key ? "Your plan" : plan.detail}</small></th>)}
              </tr>
            </thead>
            <tbody>
              {features.map(([label, read]) => (
                <tr key={label}><th scope="row">{label}</th>{Object.entries(plans).map(([key, plan]) => <td key={key}>{read(plan)}</td>)}</tr>
              ))}
              {billingReady && !organization.stripeSubscriptionId && (
                <tr>
                  <th scope="row"><span className="sr-only">Choose</span></th>
                  <td />
                  <td><ActionButton permission="billing" action={startCheckout.bind(null, "PRO")}>Choose Pro</ActionButton></td>
                  <td><ActionButton permission="billing" action={startCheckout.bind(null, "TEAM")}>Choose Team</ActionButton></td>
                  <td />
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="panel-empty">Beacon never deletes history when a plan changes. Going over a limit only stops you adding more.</p>
      </Panel>
    </div>
  );
}
