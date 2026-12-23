"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Archive, Flag, Pause, Play, Search, Tag, X } from "lucide-react";
import { updatePages } from "@/app/actions/website";
import { Field, plural } from "@/components/kit";
import { ActionButton, FormDialog, useCan } from "@/components/kit/form";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { ShellRoute } from "@/lib/workspace-page";
import { ProjectCardList } from "./page-card";
import { ScanWebsiteButton } from "./scan-website";

const views = {
  all: "Every page",
  high: "High priority",
  issues: "With issues",
  failed: "Failed",
  unscanned: "Not scanned",
  paused: "Paused",
};
type View = keyof typeof views;
const shows: Record<View, (page: ShellRoute) => boolean> = {
  all: () => true,
  high: (page) => page.highPriority,
  issues: (page) => page.impacts.length > 0,
  failed: (page) => page.failed,
  unscanned: (page) => !page.scannedAt,
  paused: (page) => page.status === "PAUSED",
};
const batch = 24;

export function PagesView({ websiteId, pages }: { websiteId: string; pages: ShellRoute[] }) {
  const canEdit = useCan("edit");
  const canScan = useCan("scan");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<View>("all");
  const [selected, setSelected] = useState(new Set<string>());
  const [limit, setLimit] = useState(batch);
  const wanted = useSearchParams().get("page");
  useEffect(() => {
    if (wanted) document.getElementById("page-" + wanted)?.scrollIntoView({ block: "center" });
  }, [wanted]);
  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return pages.filter(
      (page) => shows[view](page) && (!needle || [page.name, page.url, page.group].some((text) => text?.toLowerCase().includes(needle))),
    );
  }, [pages, query, view]);
  // The page someone came for must be on screen, however long the list is.
  const from = wanted ? matches.findIndex((page) => page.id === wanted) + 1 : 0;
  const shown = matches.slice(0, Math.max(limit, from));
  const groups = [...Map.groupBy(shown, (page) => page.group ?? "")].sort(([a], [b]) => (a ? (b ? a.localeCompare(b) : -1) : 1));
  const ids = [...selected].filter((id) => pages.some((page) => page.id === id));
  const chosen = pages.filter((page) => selected.has(page.id));
  const names = [...new Set(pages.flatMap((page) => page.group ?? []))];
  const allPaused = chosen.length > 0 && chosen.every((page) => page.status === "PAUSED");
  const allHigh = chosen.length > 0 && chosen.every((page) => page.highPriority);
  const select = (id: string, on: boolean) =>
    setSelected((now) => {
      const next = new Set(now);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  return (
    <>
      <div className="list-tools">
        {canScan && (
          <span className="select-all">
            <Checkbox
              id="select-pages"
              checked={matches.length > 0 && matches.every((page) => selected.has(page.id)) ? true : ids.length ? "indeterminate" : false}
              onCheckedChange={(on) => setSelected(new Set(on === true ? matches.map((page) => page.id) : []))}
            />
            <label htmlFor="select-pages">Select all</label>
          </span>
        )}
        <Select value={view} onValueChange={(next) => setView(next as View)}>
          <SelectTrigger aria-label="Show pages" className="query-select" data-on={view !== "all"}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {Object.entries(views).map(([value, label]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="search">
          <Search aria-hidden />
          <input type="search" aria-label="Find a page" placeholder="Find a page…" value={query} onChange={(event) => setQuery(event.target.value)} />
        </label>
      </div>
      {ids.length > 0 && (
        <div className="bulk surface-raised" role="region" aria-label="Selected pages">
          <b>{ids.length} selected</b>
          <ScanWebsiteButton id={websiteId} ids={ids} pages={ids.length} label="Scan" variant="secondary" />
          {canEdit && (
            <>
              <ActionButton action={() => updatePages(websiteId, ids, { change: "priority", value: !allHigh })} done="Pages updated">
                <Flag /> {allHigh ? "Remove priority" : "High priority"}
              </ActionButton>
              <ActionButton action={() => updatePages(websiteId, ids, { change: "status", value: allPaused ? "ACTIVE" : "PAUSED" })} done={allPaused ? "Pages resumed" : "Pages paused"}>
                {allPaused ? <Play /> : <Pause />} {allPaused ? "Resume" : "Pause"}
              </ActionButton>
              <FormDialog
                trigger={
                  <Button variant="secondary">
                    <Tag /> Group
                  </Button>
                }
                title={`Group ${plural(ids.length, "page")}`}
                detail="Groups follow your business, like Checkout or Account. Leave it empty to remove the group."
                action={(form) => updatePages(websiteId, ids, { change: "group", value: String(form.get("group") ?? "") })}
                submit="Save group"
                saved="Pages grouped"
              >
                <Field label="Group">
                  <Input name="group" list="page-groups" maxLength={60} placeholder="Checkout" autoComplete="off" />
                </Field>
                <datalist id="page-groups">
                  {names.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </FormDialog>
              <ActionButton
                action={() => updatePages(websiteId, ids, { change: "status", value: "ARCHIVED" })}
                done="Pages archived"
                confirm={{ title: `Archive ${plural(ids.length, "page")}?`, detail: "Scans stop and the pages leave your scores. Their history stays, and you can restore them.", submit: "Archive" }}
              >
                <Archive /> Archive
              </ActionButton>
            </>
          )}
          <button type="button" className="icon-action ms-auto" aria-label="Clear selection" title="Clear selection" onClick={() => setSelected(new Set())}>
            <X />
          </button>
        </div>
      )}
      {!matches.length && (
        <p role="status" className="panel-empty text-center">
          No pages match.
        </p>
      )}
      {groups.map(([group, list]) => (
        <section key={group} className="stack" aria-label={group || "Pages"}>
          {names.length > 0 && <h2 className="group-title">{group || "No group"}</h2>}
          <ProjectCardList pages={list} selected={selected} onSelect={canScan ? select : undefined} />
        </section>
      ))}
      {matches.length > shown.length && (
        <Button variant="secondary" className="mx-auto" onClick={() => setLimit(shown.length + batch)}>
          Show {Math.min(batch, matches.length - shown.length)} more
        </Button>
      )}
    </>
  );
}

export function RestorePage({ websiteId, id }: { websiteId: string; id: string }) {
  return (
    <ActionButton permission="edit" action={() => updatePages(websiteId, [id], { change: "status", value: "ACTIVE" })} done="Page restored">
      Restore
    </ActionButton>
  );
}
