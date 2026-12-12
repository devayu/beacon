"use client";
import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Search } from "lucide-react";
import { impactNames, impacts, type Impact, type latestIssues } from "@/lib/issues";
import { SevDot } from "@/components/lens";

export function IssueList({
  issues,
  rule,
  impact,
}: {
  issues: ReturnType<typeof latestIssues>;
  rule?: string;
  impact?: string;
}) {
  const [query, setQuery] = useState(rule ?? "");
  const [shown, setShown] = useState<Impact[]>(
    impact && (impacts as readonly string[]).includes(impact)
      ? [impact as Impact]
      : [...impacts],
  );
  const q = query.trim().toLowerCase();
  const visible = issues.filter(
    (i) =>
      shown.includes(i.impact) &&
      (rule && query === rule
        ? i.ruleId === rule
        : [i.routeName, i.ruleId, i.help].join(" ").toLowerCase().includes(q)),
  );
  if (!issues.length)
    return (
      <div className="surface p-8 text-center">
        <SevDot impact="OK" className="size-3" />
        <h2 className="mt-3 text-lg">Nothing open</h2>
        <p className="mt-1 text-ink-3">
          No findings on the latest scan of any page.{" "}
          <Link href="/routes" className="underline">
            Go to projects
          </Link>
        </p>
      </div>
    );
  return (
    <section className="flex flex-col gap-3">
      <div className="list-tools">
        {impacts.map((imp) => {
          const count = issues.filter((i) => i.impact === imp).length;
          if (!count) return null;
          const on = shown.includes(imp);
          return (
            <button
              key={imp}
              className="filter-chip"
              data-sev={imp}
              aria-pressed={on}
              onClick={() =>
                setShown((s) => (on ? s.filter((x) => x !== imp) : [...s, imp]))
              }
            >
              <SevDot impact={imp} />
              {impactNames[imp]}
              <b>{count}</b>
            </button>
          );
        })}
        <label className="search">
          <Search />
          <input
            type="search"
            aria-label="Search findings"
            placeholder="Search findings…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className="rows surface">
        {visible.map((i, n) => (
          <Link
            className="row rise"
            style={{ animationDelay: `${Math.min(n, 12) * 25}ms` }}
            key={i.id}
            href={`/routes/${i.routeId}?issue=${i.id}`}
          >
            <SevDot impact={i.impact} />
            <span className="min-w-0">
              <b>{i.help}</b>
              <small>{impactNames[i.impact]} · <span className="mono">{i.ruleId}</span></small>
            </span>
            <bdi className="row-page truncate">{i.routeName}</bdi>
            <span className="row-meta mono">
              {i.count} {i.count === 1 ? "element" : "elements"}
            </span>
            <ChevronRight className="row-arrow" />
          </Link>
        ))}
        {!visible.length && (
          <div className="p-6 text-center text-ink-3">
            <p role="status">No findings match.</p>
            <button
              className="mt-2 underline"
              onClick={() => {
                setQuery("");
                setShown([...impacts]);
                window.history.replaceState(null, "", "/issues");
              }}
            >
              Clear filters
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
