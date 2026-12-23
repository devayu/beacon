import Link from "next/link";
import { getAnalytics } from "@/app/dal/analytics";
import { getAttention } from "@/app/dal/attention";
import { getWebsite } from "@/app/dal/websites";
import { MoreLink, Panel, plural, Score, SevCounts, type Counts } from "@/components/kit";
import { AttentionList } from "@/components/workspace/attention-list";
import { HealthPanel } from "@/components/workspace/health";
import { pagePath } from "@/lib/url";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  return { title: (await getWebsite((await params).id)).title };
}

export default async function WebsiteOverview({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const base = "/websites/" + id;
  const [site, data, attention] = await Promise.all([getWebsite(id), getAnalytics(id, 30), getAttention(id)]);
  const scanned = site.pages.filter((page) => page.score !== null);
  const worst = scanned
    .filter((page) => page.issues.length)
    .sort((a, b) => Number(b.highPriority) - Number(a.highPriority) || a.score! - b.score!)
    .slice(0, 5);
  return (
    <>
      <HealthPanel data={data} title="Website health" target={site.targetScore} issues={base + "/issues"} analytics={"/analytics?website=" + id} />
      {attention.length > 0 && (
        <Panel title="Needs attention" flush>
          <AttentionList items={attention} />
        </Panel>
      )}
      <Panel title="Pages to fix first" flush action={<MoreLink href={base + "/routes"}>All pages</MoreLink>}>
        {worst.length ? (
          <ul className="list">
            {worst.map((page) => (
              <li key={page.id}>
                <Link href={"/routes/" + page.id} className="site-link">
                  <span className="grow">
                    <b>{pagePath(page.name, page.url)}</b>
                    <small>{[page.highPriority && "High priority", page.group].filter(Boolean).join(" · ") || plural(page.issues.length, "finding")}</small>
                  </span>
                  <SevCounts counts={page.issues.reduce<Counts>((all, { impact }) => ({ ...all, [impact]: (all[impact] ?? 0) + 1 }), {})} />
                  <Score value={page.score} />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="panel-empty">{scanned.length ? "No open findings on any scanned page." : "Nothing scanned yet. Scan the website to see where to start."}</p>
        )}
      </Panel>
    </>
  );
}
