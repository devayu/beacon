"use client";

import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { impacts, type Impact } from "@beacon/core";
import { SevDot } from "@/components/lens";
import { Segmented } from "@/components/lens/segmented";
import { Button } from "@/components/ui/button";
import { impactNames } from "@/lib/issues";
import { useQuery } from "./query-select";

export function ImpactFilter({ counts }: { counts: Partial<Record<Impact, number>> }) {
  const { params, set } = useQuery();
  const on = (params.get("impact")?.split(",") ?? []).filter((item) => (impacts as readonly string[]).includes(item));
  return (
    <>
      {impacts.map((impact) => (
        <button
          key={impact}
          type="button"
          className="filter-chip"
          data-sev={impact}
          aria-pressed={!on.length || on.includes(impact)}
          onClick={() => {
            const next = on.includes(impact) ? on.filter((item) => item !== impact) : [...on, impact];
            set({ impact: next.length === impacts.length ? null : next.join(",") });
          }}
        >
          <SevDot impact={impact} />
          {impactNames[impact]}
          <b>{counts[impact] ?? 0}</b>
        </button>
      ))}
    </>
  );
}

export function IssueSearch() {
  const { params, set } = useQuery();
  const applied = params.get("q") ?? "";
  const [text, setText] = useState(applied);
  const typed = useRef(applied);
  useEffect(() => {
    // Cleared from somewhere else, such as Clear filters.
    if (applied !== typed.current) {
      typed.current = applied;
      setText(applied);
    }
  }, [applied]);
  useEffect(() => {
    if (text.trim() === typed.current) return;
    const timer = setTimeout(() => {
      typed.current = text.trim();
      set({ q: text.trim() });
    }, 250);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set only wraps the router
  }, [text]);
  return (
    <label className="search">
      <Search aria-hidden />
      <input type="search" aria-label="Search issues" placeholder="Search issues…" value={text} onChange={(event) => setText(event.target.value)} />
    </label>
  );
}

export function ViewSwitch() {
  const { params, set } = useQuery();
  return (
    <Segmented
      label="Group issues"
      value={params.get("view") === "rules" ? "rules" : "list"}
      options={[
        { value: "list", label: "Issues" },
        { value: "rules", label: "By rule" },
      ]}
      onChange={(view) => set({ view: view === "list" ? null : view })}
    />
  );
}

const names = ["q", "impact", "status", "website", "assignee", "category", "rule", "page", "journey", "viewport", "label", "criterion", "since"];

export function ClearFilters({ items, all }: { items?: { key: string; label: string }[]; all?: boolean }) {
  const { params, set } = useQuery();
  if (all)
    return names.some((name) => params.get(name)) ? (
      <Button variant="secondary" onClick={() => set(Object.fromEntries(names.map((name) => [name, null])))}>
        Clear filters
      </Button>
    ) : null;
  return (
    <div className="flex flex-wrap gap-2">
      {items!.map(({ key, label }) => (
        <button key={key} type="button" className="filter-chip" aria-pressed="true" aria-label={"Remove filter, " + label} onClick={() => set({ [key]: null })}>
          {label} <X size={14} aria-hidden />
        </button>
      ))}
    </div>
  );
}
