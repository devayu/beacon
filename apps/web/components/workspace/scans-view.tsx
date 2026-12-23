import Link from "next/link";
import { getScans, type ScanQuery } from "@/app/dal/history";
import { getWebsites } from "@/app/dal/websites";
import { Empty, plural } from "@/components/kit";
import { Pager } from "./pager";
import { QuerySelect } from "./query-select";
import { ScanRows } from "./scan-rows";

/** Every attempt, including the ones that failed. */
export async function ScansView({ query, websiteId }: { query: ScanQuery; websiteId?: string }) {
  const [{ scans, page, pages, total }, websites] = await Promise.all([
    getScans(query, websiteId),
    websiteId ? null : getWebsites(),
  ]);
  const filtered = !!(query.website || query.status || query.trigger || query.page || query.run);
  if (!total && !filtered)
    return (
      <Empty title="No scans yet">
        <Link href={websiteId ? `/websites/${websiteId}/routes` : "/websites"} className="underline">
          Choose a page to scan
        </Link>
      </Empty>
    );
  return (
    <>
      <div className="list-tools">
        {websites && (
          <QuerySelect
            name="website"
            label="Website"
            fallback="all"
            options={[{ value: "all", label: "Every website" }, ...websites.filter((site) => !site.archivedAt).map((site) => ({ value: site.id, label: site.name }))]}
          />
        )}
        <QuerySelect
          name="status"
          label="Result"
          fallback="all"
          options={[
            { value: "all", label: "Any result" },
            { value: "done", label: "Completed" },
            { value: "failed", label: "Failed or blocked" },
            { value: "running", label: "In progress" },
            { value: "cancelled", label: "Cancelled" },
          ]}
        />
        <QuerySelect
          name="trigger"
          label="Started by"
          fallback="all"
          options={[
            { value: "all", label: "Started any way" },
            { value: "MANUAL", label: "Started by hand" },
            { value: "SCHEDULE", label: "Scheduled" },
            { value: "VERIFY", label: "Verifying a fix" },
            { value: "API", label: "API" },
            { value: "DEPLOY", label: "CI" },
          ]}
        />
        <p className="ms-auto text-[13.5px] text-ink-3" role="status">
          {plural(total, "scan")}
        </p>
      </div>
      {scans.length ? (
        <div className="surface">
          <ScanRows scans={scans} showWebsite={!websiteId} />
        </div>
      ) : (
        <Empty title="No scans match">Change a filter to see more.</Empty>
      )}
      <Pager page={page} pages={pages} query={query} label="Scan history pages" />
    </>
  );
}
