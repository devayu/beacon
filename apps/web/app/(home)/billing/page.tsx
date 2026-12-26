import { headers } from "next/headers";
import { Check } from "lucide-react";
import { limitsFor, plans, type PlanLimits } from "@beacon/core";
import { prisma } from "@beacon/db";
import { changePlan, keepPlan, openPortal, startCheckout } from "@/app/actions/billing";
import { PageHead, Panel } from "@/components/kit";
import { ActionButton } from "@/components/kit/form";
import { PlanPending } from "@/components/workspace/plan-pending";
import { billingReady, getTransaction, planAmounts, syncSubscription } from "@/lib/billing";
import { contactEmail } from "@/lib/legal";
import { getWorkspace } from "@/lib/workspace";

export const metadata = { title: "Billing" };

const count = (value: number | null, one: string, many = one + "s") =>
  value === null ? `Unlimited ${many}` : `${value.toLocaleString("en")} ${value === 1 ? one : many}`;
const exportsOf = (plan: PlanLimits) =>
  new Intl.ListFormat("en").format(plan.exports.map((name) => name.toUpperCase())) + " exports";
const { FREE, PRO, TEAM } = plans;
const cards = [
  {
    key: "FREE" as const,
    has: [
      count(FREE.pages, "page"), count(FREE.members, "person", "people"), count(FREE.scheduled, "monitored page"),
      count(FREE.ci, "API scan") + " a month", exportsOf(FREE),
    ],
  },
  {
    key: "PRO" as const,
    has: [
      count(PRO.pages, "page"), count(PRO.members, "person", "people"), count(PRO.scheduled, "monitored page"),
      count(PRO.ci, "API scan"), "Journeys and pages behind sign-in", exportsOf(PRO),
    ],
  },
  {
    key: "TEAM" as const,
    has: ["Everything in Pro", count(TEAM.pages, "page"), count(TEAM.members, "person", "people"), "Your logo on reports"],
  },
];
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

/** Asks Paddle directly after a checkout, so the plan never waits on a webhook. */
async function settle(id: string, transaction: string) {
  try {
    const { subscription_id: subscription } = await getTransaction(transaction);
    if (subscription) await syncSubscription(subscription);
  } catch {
    return null;
  }
  return prisma.organization.findUnique({ where: { id } });
}

export default async function BillingPage({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const [{ done }, workspace, amounts] = await Promise.all([
    searchParams,
    getWorkspace(),
    headers().then((all) => planAmounts(all.get("x-vercel-ip-country") ?? all.get("cf-ipcountry"))),
  ]);
  const { paddleSubscriptionId: before, paddleTransactionId: paid } = workspace.organization;
  const settled = billingReady && done && !before && paid ? await settle(workspace.organization.id, paid) : null;
  const organization = settled ?? workspace.organization;
  const limits = settled ? limitsFor(settled.plan, billingReady) : workspace.limits;
  const subscribed = !!organization.paddleSubscriptionId;
  const project = { organizationId: organization.id };
  const month = new Date();
  month.setUTCDate(1);
  month.setUTCHours(0, 0, 0, 0);
  const [pages, members, scheduled, ci] = await Promise.all([
    prisma.route.count({ where: { project, status: { not: "ARCHIVED" } } }),
    prisma.member.count({ where: { organizationId: organization.id } }),
    prisma.route.count({ where: { project, nextScanAt: { not: null } } }),
    prisma.scanJob.count({ where: { route: { project }, createdAt: { gte: month }, trigger: { in: ["API", "DEPLOY"] } } }),
  ]);
  const usage = [
    { label: "Pages", used: pages, limit: limits.pages },
    { label: "People", used: members, limit: limits.members },
    { label: "Monitored pages", used: scheduled, limit: limits.scheduled },
    { label: "API scans this month", used: ci, limit: limits.ci },
  ];
  const plan = plans[organization.plan];
  const ends = organization.planRenewsAt && day.format(organization.planRenewsAt);
  const over = limits.pages !== null && pages > limits.pages;
  const full = limits.pages !== null && pages === limits.pages;
  const changeable = billingReady && organization.plan !== "ENTERPRISE" && !organization.planEnding && !organization.planPastDue;
  const next = organization.plan === "FREE" ? "PRO" : "TEAM";
  const nothing = amounts.PRO?.replace(/[\d.,]+/, "0");
  return (
    <div className="ws-page">
      <PageHead title="Billing" detail="Your plan, what you’re using and how you pay." />
      {billingReady && done && paid && (subscribed ? <p className="note" role="status">You’re on {plan.name}. Paddle emailed your receipt.</p> : <PlanPending />)}
      {organization.planPastDue && (
        <div className="note flex flex-wrap items-center justify-between gap-3" role="status">
          <span>The last payment failed. Update your payment method to keep {plan.name}. Paddle will try again.</span>
          <ActionButton permission="billing" variant="default" action={openPortal}>Update payment method</ActionButton>
        </div>
      )}
      {!billingReady && <p className="note">Billing isn’t set up on this Beacon, so every feature is on and nothing is limited. To sell plans, add the Paddle keys listed in the README.</p>}
      <Panel
        title={billingReady ? `You’re on ${plan.name}` : "Usage"}
        detail={billingReady && (
          <>
            {organization.planEnding && ends ? `${plan.name} ends on ${ends}. Then this workspace moves to Free.`
              : subscribed && ends ? `Renews on ${ends}.`
                : organization.plan === "FREE" && "You’re not paying anything."}
            {over && <> You have {pages.toLocaleString("en")} pages and {plan.name} includes {limits.pages!.toLocaleString("en")}. Nothing is deleted, but you can’t add more until you upgrade or archive some.</>}
            {full && <> You’ve used all your pages. To add more, upgrade or archive some.</>}
          </>
        )}
        action={billingReady && organization.paddleCustomerId && (
          <div className="flex flex-wrap gap-2">
            <ActionButton permission="billing" action={openPortal}>Manage payment</ActionButton>
            {organization.planEnding && <ActionButton permission="billing" variant="default" action={keepPlan} done="Your plan will renew">Keep {plan.name}</ActionButton>}
          </div>
        )}
      >
        <ul className="usage">
          {usage.map(({ label, used, limit }) => (
            <li key={label}>
              <span>{label}</span>
              <span className="usage-count"><b>{used.toLocaleString("en")}</b> {limit === null ? "no limit" : `of ${limit.toLocaleString("en")}`}</span>
              {limit !== null && <span className="bar-track" aria-hidden><i data-sev={used > limit ? "SERIOUS" : undefined} style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></span>}
            </li>
          ))}
        </ul>
      </Panel>
      <section aria-labelledby="plans" className="plans">
        <header>
          <h2 id="plans">Plans</h2>
          <p>Every plan covers any number of websites. Pages are counted across all of them. You can have one free workspace.</p>
        </header>
        <ul>
          {cards.map(({ key, has }) => {
            const { name, detail } = plans[key];
            const yours = billingReady && organization.plan === key;
            const price = key === "FREE" ? nothing : amounts[key];
            return (
              <li key={key} className="surface" aria-current={yours || undefined}>
                <h3>{name}</h3>
                <p>{detail}</p>
                {price && <p className="plan-price"><b>{price}</b> a month</p>}
                <div className="plan-action">
                  {yours ? <span className="plan-yours"><Check aria-hidden size={16} /> Your plan</span>
                    : changeable && key !== "FREE" && (subscribed ? (
                      <ActionButton
                        permission="billing"
                        variant={key === next ? "default" : "secondary"}
                        className="w-full"
                        action={changePlan.bind(null, key)}
                        done={"You’re on " + name}
                        confirm={key === "TEAM"
                          ? { title: "Move to Team?", detail: "You pay the difference for the rest of this month now. After that, Team renews at its own price.", submit: "Move to Team", safe: true }
                          : { title: "Move to Pro?", detail: "Pro’s limits apply right away. What’s left of Team comes off your next payment. Nothing is deleted.", submit: "Move to Pro", safe: true }}
                      >
                        Move to {name}
                      </ActionButton>
                    ) : (
                      <ActionButton permission="billing" variant={key === next ? "default" : "secondary"} className="w-full" action={startCheckout.bind(null, key)}>Choose {name}</ActionButton>
                    ))}
                  {!yours && changeable && key === "FREE" && subscribed && <span>To go back to Free, cancel in Manage payment.</span>}
                </div>
                <ul>
                  {has.map((item) => <li key={item}><Check aria-hidden size={16} /> {item}</li>)}
                </ul>
              </li>
            );
          })}
        </ul>
        <p>
          {billingReady && "Prices are monthly, and the checkout shows any tax. "}Changing plans never deletes your history.
          {" "}Need more than {TEAM.pages.toLocaleString("en")} pages? <a href={"mailto:" + contactEmail}>Email us about Enterprise</a>.
        </p>
      </section>
    </div>
  );
}
