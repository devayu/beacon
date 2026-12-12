"use client";

import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Search,
} from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";

type Element = { html: string; target?: unknown[] };

type PickerProps = {
  elements: Element[];
  index: number;
  onChange: (index: number) => void;
};

// Use the scan's text and selector without mounting any of the site's markup.
function describe({ html, target }: Element, index: number) {
  const selector = target
    ?.flat()
    .filter((part) => typeof part === "string")
    .join(" › ");
  const tag = html.match(/^<([\w-]+)/)?.[1];
  const label = html.match(
    /\s(?:aria-label|alt|title|placeholder|name)="([^"]+)"/i,
  )?.[1];
  const text = html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const title = label || text || (tag && `<${tag}>`) || "Element";
  const detail = selector || html;
  return { index, title, detail, search: (title + " " + detail).toLowerCase() };
}

function ElementList({ elements, index, onChange }: PickerProps) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(index);
  const options = useMemo(() => elements.map(describe), [elements]);
  const needle = query.trim().toLowerCase();
  const matches = !needle
    ? options
    : /^#?\d+$/.test(needle)
      ? options.filter(
          (item) => item.index + 1 === Number(needle.replace("#", "")),
        )
      : options.filter((item) => item.search.includes(needle));
  const active = matches[cursor];
  const activeRow = useRef<HTMLLIElement>(null);

  useLayoutEffect(() => {
    const row = activeRow.current;
    const list = row?.parentElement;
    if (!row || !list) return;
    // The popover gets its available height after it has been positioned.
    // Scroll just the options, keeping the report and search field still.
    function reveal() {
      if (!row || !list) return;
      const bottom = row.offsetTop + row.offsetHeight;
      if (row.offsetTop < list.scrollTop) list.scrollTop = row.offsetTop;
      else if (bottom > list.scrollTop + list.clientHeight)
        list.scrollTop = bottom - list.clientHeight;
    }
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(list);
    return () => observer.disconnect();
  }, [active, query]);

  return (
    <>
      <label className="search">
        <Search aria-hidden />
        <input
          role="combobox"
          aria-label="Find affected element"
          aria-autocomplete="list"
          aria-expanded
          aria-controls={id}
          aria-activedescendant={active ? id + "-" + active.index : undefined}
          placeholder="Find by number, text or selector…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setCursor(0);
          }}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || !active) return;
            if (e.key === "Enter") {
              e.preventDefault();
              onChange(active.index);
            } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              const step = e.key === "ArrowDown" ? 1 : -1;
              setCursor((cursor + step + matches.length) % matches.length);
            }
          }}
        />
      </label>
      <ul id={id} role="listbox" aria-label="Affected elements">
        {matches.map((item) => (
          <li
            key={item.index}
            id={id + "-" + item.index}
            role="option"
            aria-selected={item.index === index}
            ref={active === item ? activeRow : undefined}
            data-active={active === item}
            title={item.detail}
            onClick={() => onChange(item.index)}
          >
            <span className="mono">{item.index + 1}</span>
            <span className="min-w-0">
              <bdi className="block truncate">{item.title}</bdi>
              {item.detail && (
                <bdi className="mono block truncate">{item.detail}</bdi>
              )}
            </span>
            {item.index === index && <Check size={16} aria-hidden />}
          </li>
        ))}
      </ul>
      {!matches.length && (
        <p role="status" className="p-3 text-sm text-ink-3">
          No matching elements
        </p>
      )}
    </>
  );
}

export function ElementPicker({ elements, index, onChange }: PickerProps) {
  const [open, setOpen] = useState(false);
  const count = elements.length;
  if (count < 2) return null;
  return (
    <div className="ld-picker">
      <button
        className="icon-action"
        aria-label="Previous element"
        onClick={() => onChange((index + count - 1) % count)}
      >
        <ChevronLeft />
      </button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          className="ld-position"
          aria-label={`Affected element, ${index + 1} of ${count}`}
        >
          {index + 1} of {count} <ChevronDown size={14} aria-hidden />
        </PopoverTrigger>
        <PopoverContent
          className="element-picker"
          aria-label="Choose affected element"
          align="end"
          sideOffset={6}
          collisionPadding={12}
        >
          <ElementList
            elements={elements}
            index={index}
            onChange={(next) => {
              setOpen(false);
              if (next !== index) onChange(next);
            }}
          />
        </PopoverContent>
      </Popover>
      <button
        className="icon-action"
        aria-label="Next element"
        onClick={() => onChange((index + 1) % count)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
