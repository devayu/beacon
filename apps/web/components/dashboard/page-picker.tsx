"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Globe2, Search } from "lucide-react";
import {
  type PageChoices,
  registerPages,
} from "@/app/actions/route/register-route";
import { CronSelector } from "@/components/cron-selector";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { usePlanUse } from "@/components/kit/form";
import { batchLimit, scheduleSchema } from "@/lib/zod-schemas";
import { isActionError } from "@/lib/error";

const pageSize = 50;

function path(url: string) {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search + parsed.hash;
}

export function PagePicker({
  choices,
  pending,
  startTransition,
  onBack,
  backLabel = "Back",
  onAdded,
}: {
  choices: PageChoices;
  pending: boolean;
  startTransition: React.TransitionStartFunction;
  onBack: () => void;
  backLabel?: string;
  onAdded: (
    result: { id: string; websiteId: string; count: number; host: string },
    scan: boolean,
  ) => void;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus({ preventScroll: true });
  }, []);
  const { pages, host, sitemapUrls, partial } = choices;
  const use = usePlanUse();
  const room = use ? Math.max(0, use.limit - use.used) : Infinity;
  const [selected, setSelected] = useState(
    () =>
      new Set(
        pages.filter((p) => p.entered && !p.existing).slice(0, room).map((p) => p.index),
      ),
  );
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [monitor, setMonitor] = useState(false);
  const [error, setError] = useState("");
  const results = useMemo(() => {
    const search = query.trim().toLowerCase();
    return pages.filter(
      (p) => !search || path(p.url).toLowerCase().includes(search),
    );
  }, [pages, query]);
  const visible = results.slice(offset, offset + pageSize);
  const pageOnly = results.length > batchLimit;
  const available = (pageOnly ? visible : results).filter((p) => !p.existing);
  const all =
    available.length > 0 && available.every((p) => selected.has(p.index));
  const count = selected.size;
  function toggle(indexes: number[], checked: boolean) {
    const next = new Set(selected);
    for (const index of indexes) {
      if (checked) next.add(index);
      else next.delete(index);
    }
    if (next.size > batchLimit) {
      setError(
        `Add up to ${batchLimit} pages at once. Narrow your search or select fewer pages.`,
      );
      return;
    }
    if (checked && next.size > room) {
      setError(
        `Your ${use!.plan} plan has room for ${room} more ${room === 1 ? "page" : "pages"}. Select fewer, or upgrade in Billing.`,
      );
      return;
    }
    setError("");
    setSelected(next);
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const scan =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") !==
      "save";
    const schedule = scheduleSchema.safeParse({
      time: data.get("time"),
      schedule: { repeat: data.get("repeat"), day: data.get("day") },
    });
    if (monitor && !schedule.success) return setError("Choose a scan time.");
    if (!count || pending) return;
    setError("");
    startTransition(async () => {
      const result = await registerPages({
        token: choices.token,
        indexes: [...selected],
        scan,
        monitoring: monitor && schedule.success ? schedule.data : null,
      }).catch(() => ({
        error: "Couldn’t add pages. Check your connection and try again.",
      }));
      if (isActionError(result)) setError(result.error);
      else onAdded(result, scan);
    });
  }

  return (
    <>
      <DialogHeader className="min-w-0">
        <DialogTitle tabIndex={-1} ref={title}>
          Choose pages
        </DialogTitle>
        <DialogDescription className="flex min-w-0 items-center gap-2">
          <Globe2 size={16} aria-hidden className="shrink-0" />
          <bdi className="truncate">{host}</bdi>
          {pages.length > 1 && (
            <span
              className="shrink-0 text-ink-3"
              title={sitemapUrls.join("\n")}
            >
              · {pages.length} {pages.length === 1 ? "page" : "pages"}
            </span>
          )}
        </DialogDescription>
      </DialogHeader>
      <form className="grid min-w-0 gap-4" onSubmit={submit}>
        <fieldset disabled={pending} className="grid min-w-0 gap-2">
          {!sitemapUrls.length ? (
            <p className="text-sm text-ink-3">
              {choices.listed
                ? "Read from your list."
                : pages.length > 1
                  ? `No sitemap found, so Beacon followed the site’s links${partial ? " as far as it could in 12 seconds" : ""}.`
                  : "No sitemap or links found. Add this page or enter another address."}
            </p>
          ) : (
            partial && (
              <p role="status" className="text-sm text-ink-3">
                Only part of the sitemap loaded. Enter a smaller sitemap URL to
                find more pages.
              </p>
            )
          )}
          {pages.length > 1 && (
            <>
              <div className="relative">
                <Search
                  size={16}
                  aria-hidden
                  className="pointer-events-none absolute top-1/2 start-3 -translate-y-1/2 text-ink-3"
                />
                <Input
                  type="search"
                  placeholder="Filter paths"
                  aria-label="Filter paths"
                  className="path-filter"
                  value={query}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") event.preventDefault();
                  }}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setOffset(0);
                    setError("");
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-2 text-[13px]">
                <span role="status" className="text-ink-2">
                  {count} selected{use && ` · ${room - count} left on ${use.plan}`}{query && ` · ${results.length} matches`}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!available.length}
                  onClick={() =>
                    toggle(
                      available.map((p) => p.index),
                      !all,
                    )
                  }
                >
                  {all ? "Deselect" : "Select"}{" "}
                  {pageOnly ? "visible" : query ? "matches" : "all"}
                </Button>
              </div>
            </>
          )}
          <ul
            key={query + ":" + offset}
            className="path-list well"
            aria-label="Pages"
          >
            {visible.map(({ index, url, existing, entered }) => (
              <li key={index}>
                <label
                  className="path-option"
                  data-selected={selected.has(index)}
                  data-existing={existing}
                >
                  <Checkbox
                    disabled={existing || pending}
                    checked={existing || selected.has(index)}
                    onCheckedChange={(value) => toggle([index], value === true)}
                    aria-label={path(url)}
                  />
                  <bdi className="mono min-w-0 [overflow-wrap:anywhere]">
                    {path(url)}
                  </bdi>
                  {(existing || entered) && (
                    <span className="ms-auto shrink-0 text-[12.5px] text-ink-3">
                      {existing ? "Already added" : "Entered"}
                    </span>
                  )}
                </label>
              </li>
            ))}
            {!results.length && (
              <li className="p-4 text-center text-sm text-ink-3">
                No paths match your search.
              </li>
            )}
          </ul>
          {results.length > pageSize && (
            <div className="flex items-center justify-between text-sm">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!offset}
                onClick={() => setOffset(offset - pageSize)}
              >
                Previous
              </Button>
              <span>
                {offset + 1}–{offset + visible.length} of {results.length}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={offset + pageSize >= results.length}
                onClick={() => setOffset(offset + pageSize)}
              >
                Next
              </Button>
            </div>
          )}
          <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm font-medium">
            <Checkbox
              aria-label="Monitor selected pages"
              checked={monitor}
              onCheckedChange={(value) => setMonitor(value === true)}
            />
            Monitor selected pages
            <span className="ms-auto text-[13px] font-normal text-ink-3">
              {monitor ? "UTC" : "Optional"}
            </span>
          </label>
          {monitor && <CronSelector />}
        </fieldset>
        {error && (
          <p
            className="text-sm text-destructive [overflow-wrap:anywhere]"
            role="alert"
          >
            {error}
          </p>
        )}
        <DialogFooter className="picker-footer">
          <Button
            type="button"
            variant="ghost"
            disabled={pending}
            onClick={onBack}
            className="sm:me-auto"
          >
            <ArrowLeft />
            {backLabel}
          </Button>
          {!monitor && (
            <Button
              type="submit"
              value="save"
              variant="secondary"
              disabled={pending || !count}
            >
              Add only
            </Button>
          )}
          <Button type="submit" value="scan" disabled={pending || !count}>
            {pending ? (
              <>
                <span className="spinner" />
                Adding…
              </>
            ) : (
              `Add & scan${count ? " (" + count + ")" : ""}`
            )}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
