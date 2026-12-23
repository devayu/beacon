import Link from "next/link";
import { categories, criterion, impacts, statusNames, viewports } from "@beacon/core";
import { getIssueGroups, getIssues, type IssueQuery } from "@/app/dal/issues";
import { getWebsiteOptions } from "@/app/dal/options";
import { getMembers } from "@/app/dal/websites";
import { Empty, plural, RowArrow } from "@/components/kit";
import { SevDot } from "@/components/lens";
import { IssueSearch, ImpactFilter, ViewSwitch, ClearFilters } from "./issue-filters";
import { IssueTable } from "./issue-table";
import { Pager } from "./pager";
import { QuerySelect } from "./query-select";

/** The backlog, for every website or for one. Filters live in the address. */
export async function IssuesView({ query, websiteId }: { query: IssueQuery; websiteId?: string }) {
  const grouped = query.view === "rules";
  const [data, groups, members, websites] = await Promise.all([
    getIssues(query, websiteId),
    grouped ? getIssueGroups(query, websiteId) : [],
    getMembers(),
    websiteId ? [] : getWebsiteOptions(),
  ]);
  const base = websiteId ? `/websites/${websiteId}/issues` : "/issues";
  if (!data.everything)
    return (
      <Empty title="Nothing found yet">
        Issues appear here after a scan and stay until a later scan proves them fixed.{" "}
        <Link href={websiteId ? `/websites/${websiteId}/routes` : "/websites"} className="underline">
          Scan a page
        </Link>
      </Empty>
    );
  const people = members.map(({ user }) => ({ value: user.id, label: user.name || user.email }));
  const special = [
    query.rule && { key: "rule", label: "Rule: " + query.rule },
    query.criterion && { key: "criterion", label: `WCAG ${query.criterion} ${criterion(query.criterion)?.name ?? ""}` },
    query.label && { key: "label", label: "Label: " + query.label },
    query.page && { key: "page", label: "One page" },
    query.journey && { key: "journey", label: "One journey" },
    query.since && { key: "since", label: "Found since " + query.since.slice(0, 10) },
  ].filter((item): item is { key: string; label: string } => !!item);
  return (
    <>
      <div className="list-tools">
        <ImpactFilter counts={data.impacts} />
        <IssueSearch />
        <ViewSwitch />
      </div>
      <div className="list-tools">
        <QuerySelect
          name="status"
          label="Status"
          fallback="open"
          options={[{ value: "open", label: "Open" }, { value: "all", label: "Any status" }, ...Object.entries(statusNames).map(([value, label]) => ({ value, label }))]}
        />
        {!websiteId && websites.length > 1 && (
          <QuerySelect name="website" label="Website" fallback="all-websites" options={[{ value: "all-websites", label: "Every website" }, ...websites]} />
        )}
        <QuerySelect
          name="assignee"
          label="Assignee"
          fallback="anyone"
          options={[{ value: "anyone", label: "Anyone" }, { value: "me", label: "Assigned to me" }, { value: "none", label: "Unassigned" }, ...people]}
        />
        <QuerySelect name="category" label="Category" fallback="all" options={[{ value: "all", label: "Every category" }, ...Object.entries(categories).map(([value, label]) => ({ value, label }))]} />
        <QuerySelect name="viewport" label="Screen size" fallback="all" options={[{ value: "all", label: "Any screen size" }, ...Object.entries(viewports).map(([value, { name }]) => ({ value, label: name }))]} />
        {data.labels.length > 0 && (
          <QuerySelect name="label" label="Label" fallback="any-label" options={[{ value: "any-label", label: "Any label" }, ...data.labels.map((label) => ({ value: label, label }))]} />
        )}
        <QuerySelect
          name="sort"
          label="Sort by"
          fallback="impact"
          options={[
            { value: "impact", label: "Most severe" },
            { value: "priority", label: "Highest priority" },
            { value: "due", label: "Due soonest" },
            { value: "newest", label: "Newest" },
            { value: "oldest", label: "Oldest" },
          ]}
        />
      </div>
      {special.length > 0 && <ClearFilters items={special} />}
      {!data.total ? (
        <Empty title={query.status || special.length || query.impact || query.q ? "No issues match" : "Nothing open"} action={<ClearFilters all />}>
          {query.status || special.length || query.impact || query.q
            ? "Change or clear the filters to see more."
            : "Every issue Beacon found is resolved or has a recorded reason."}
        </Empty>
      ) : grouped ? (
        <div className="surface">
          <ul className="rows">
            {groups
              .toSorted((a, b) => impacts.indexOf(a.impact) - impacts.indexOf(b.impact))
              .map((group) => {
                const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => !!entry[1]));
                params.delete("view");
                params.set("rule", group.rule);
                return (
                  <li key={group.rule}>
                    <Link href={`${base}?${params}`} className="row" data-wide>
                      <SevDot impact={group.impact} />
                      <span className="min-w-0">
                        <b>{group.help}</b>
                        <small>
                          {categories[group.category] ?? "Other"} · <span className="mono">{group.rule}</span>
                        </small>
                      </span>
                      <span className="row-page">{plural(group.places, "place")}</span>
                      <span className="row-page">{plural(group.elements, "element")}</span>
                      <span className="row-meta">{plural(group.issues, "issue")}</span>
                      <RowArrow />
                    </Link>
                  </li>
                );
              })}
          </ul>
        </div>
      ) : (
        <IssueTable rows={data.rows} members={people} showWebsite={!websiteId} total={data.total} />
      )}
      {!grouped && <Pager page={data.page} pages={data.pages} query={query} label="Issue pages" />}
    </>
  );
}
