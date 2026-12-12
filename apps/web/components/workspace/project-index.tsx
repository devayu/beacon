"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  FolderOpen,
  Layers,
  Pause,
  Search,
} from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { impactNames } from "@/lib/issues";
import { ReportLabel } from "@/components/screen-transition";
import { SevDot } from "@/components/lens";
import {
  pageTree,
  projectIconProps,
  projectUrl,
  type PageBranch,
} from "@/lib/url";
import type { ShellRoute } from "@/lib/workspace-page";
import { ProjectIcon } from "./project-icon";
import { preloadReport, ProjectCardList } from "./page-card";

function RouteRow({
  route,
  label,
  current,
  onNavigate,
}: {
  route: ShellRoute;
  label: string;
  current: boolean;
  onNavigate: () => void;
}) {
  const top = route.impacts[0];
  const status = route.scanPaused
    ? "Scan paused"
    : route.scanning
      ? "Scanning"
      : route.failed
        ? "Last scan failed"
        : top
          ? impactNames[top] + " findings"
          : route.scannedAt
            ? "Clean"
            : "Not scanned yet";
  return (
    <Link
      href={"/routes/" + route.id}
      title={status + " · " + route.url}
      prefetch={false}
      onClick={onNavigate}
      onNavigate={() => preloadReport(route)}
      aria-current={current ? "page" : undefined}
      className="ws-row"
    >
      <span className="ws-row-status" aria-hidden>
        {route.scanPaused ? (
          <Pause size={13} />
        ) : route.scanning ? (
          <span className="spinner" />
        ) : route.failed ? (
          <CircleAlert size={14} className="text-ink-2" />
        ) : top ? (
          <SevDot impact={top} />
        ) : route.scannedAt ? (
          <SevDot impact="OK" />
        ) : (
          <i className="ws-row-empty" />
        )}
      </span>
      <bdi className="truncate">{label}</bdi>
      <span className="sr-only path-status">{status}</span>
    </Link>
  );
}

export const Projects = createContext<[string, ShellRoute[]][]>([]);

type PageNavigation = {
  currentId?: string;
  onNavigate: () => void;
};

function PathBranch({
  node,
  depth,
  ...navigation
}: PageNavigation & {
  node: PageBranch<ShellRoute>;
  depth: number;
}) {
  return (
    <li>
      {depth > 0 && depth <= 5 && (
        <>
          <span className="path-stem" aria-hidden />
          <svg
            className="path-elbow"
            aria-hidden
            viewBox="0 0 14 18"
            preserveAspectRatio="none"
          >
            <path
              d="M1 0v6q0 11 12 11"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            />
          </svg>
        </>
      )}
      <div className="path-row" data-parent={node.children.size > 0}>
        {!node.pages.length && (
          <span className="path-prefix">
            <FolderOpen size={14} aria-hidden />
            <bdi className="truncate">{node.segment}</bdi>
          </span>
        )}
        {node.pages.map(({ page, label }) => (
          <RouteRow
            key={page.id}
            route={page}
            label={page.customName || label}
            current={page.id === navigation.currentId}
            onNavigate={navigation.onNavigate}
          />
        ))}
      </div>
      {node.children.size > 0 && (
        <ul style={depth >= 5 ? { marginInlineStart: 0 } : undefined}>
          {Array.from(node.children.values(), (child) => (
            <PathBranch
              key={child.segment}
              node={child}
              depth={depth + 1}
              {...navigation}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function filterPages(pages: ShellRoute[], query: string) {
  const needle = query.trim().toLowerCase();
  return needle
    ? pages.filter((page) =>
        [page.name, page.url].some((text) =>
          text.toLowerCase().includes(needle),
        ),
      )
    : pages;
}

export function PageTree({
  pages,
  currentId,
  onNavigate,
  query = "",
}: PageNavigation & {
  pages: ShellRoute[];
  query?: string;
}) {
  const tree = useMemo(
    () => pageTree(filterPages(pages, query)),
    [pages, query],
  );
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (!currentId || query) return;
    const container = list.current;
    const row = container?.querySelector('[aria-current="page"]');
    if (!container || !row) return;
    // Reveal the selected page once the popover has its final dimensions.
    const observer = new ResizeObserver(() => {
      if (!container.clientHeight) return;
      const delta =
        row.getBoundingClientRect().top - container.getBoundingClientRect().top;
      if (delta + row.clientHeight > container.clientHeight || delta < 0)
        container.scrollTop += delta - container.clientHeight / 2;
      observer.disconnect();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [currentId, query]);
  if (!tree.size)
    return (
      <p role="status" className="p-3 text-sm text-ink-3">
        No matching pages
      </p>
    );
  return (
    <ul
      ref={list}
      className="project-paths"
      key={query.trim() ? "search" : currentId}
    >
      {Array.from(tree.values(), (node) => (
        <PathBranch
          key={node.segment}
          node={node}
          currentId={currentId}
          onNavigate={onNavigate}
          depth={0}
        />
      ))}
    </ul>
  );
}

function PageSearch({
  query,
  onChange,
}: {
  query: string;
  onChange: (query: string) => void;
}) {
  return (
    <label className="search">
      <Search aria-hidden />
      <input
        type="search"
        aria-label="Find a project page"
        placeholder="Find a page…"
        value={query}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

const batchSize = 5;

export function ProjectCards({ site }: { site: string }) {
  const pages = useContext(Projects).find(([key]) => key === site)?.[1] ?? [];
  const pageId = useSearchParams().get("pageId");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState<number>();
  const matches = filterPages(pages, query);
  const index = pages.findIndex((page) => page.id === pageId);
  const batch = (i: number) =>
    Math.floor(Math.max(0, i) / batchSize) * batchSize;
  const start = Math.min(offset ?? batch(index), batch(matches.length - 1));
  const visible = matches.slice(start, start + batchSize);
  return (
    <>
      {pages.length > batchSize && (
        <div className="project-tools">
          <PageSearch
            query={query}
            onChange={(value) => {
              setQuery(value);
              setOffset(value.trim() ? 0 : undefined);
            }}
          />
          <div className="project-range">
            <span role="status">
              {matches.length
                ? `${start + 1}–${start + visible.length} of ${matches.length}`
                : "No matching pages"}
            </span>
            <button
              className="icon-action"
              aria-label="Previous pages"
              disabled={start === 0}
              onClick={() => setOffset(start - batchSize)}
            >
              <ChevronLeft />
            </button>
            <button
              className="icon-action"
              aria-label="Next pages"
              disabled={start + batchSize >= matches.length}
              onClick={() => setOffset(start + batchSize)}
            >
              <ChevronRight />
            </button>
          </div>
        </div>
      )}
      <ProjectCardList pages={visible} />
    </>
  );
}

function Switcher({
  site,
  id,
  start,
  label,
  children,
}: {
  site: string;
  id: string;
  start: "projects" | "pages";
  label: string;
  children: React.ReactNode;
}) {
  const projects = useContext(Projects);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  function close() {
    setOpen(false);
  }
  const content = useRef<HTMLDivElement>(null);
  const pages = projects.find(([key]) => key === selected)?.[1];
  const matches = projects.filter(([key]) =>
    key.includes(query.trim().toLowerCase()),
  );
  function show(next: string | null) {
    setSelected(next);
    setQuery("");
    requestAnimationFrame(() =>
      content.current
        ?.querySelector<HTMLElement>(
          "input, .project-options button, .project-paths a",
        )
        ?.focus({ preventScroll: true }),
    );
  }
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setQuery("");
          setSelected(start === "pages" ? site : null);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger
        className="lc-switch"
        aria-label={
          start === "pages"
            ? "Switch page, " + label
            : "Switch project, " + label
        }
      >
        {children}
        <ChevronDown size={15} aria-hidden />
      </PopoverTrigger>
      <PopoverContent
        sideOffset={6}
        align="start"
        collisionPadding={12}
        className="project-picker"
        aria-label="Switch project page"
      >
        <div ref={content} key={selected ?? "projects"} className="picker-step">
          {pages && selected ? (
            <>
              <div className="ws-group-head">
                {projects.length > 1 && (
                  <button
                    className="icon-action"
                    aria-label="All projects"
                    onClick={() => show(null)}
                  >
                    <ChevronLeft />
                  </button>
                )}
                <ProjectIcon {...projectIconProps(pages)} />
                <bdi className="truncate">{selected}</bdi>
                <span className="mono">{pages.length}</span>
              </div>
              {pages.length > batchSize && (
                <PageSearch query={query} onChange={setQuery} />
              )}
              <PageTree
                pages={pages}
                currentId={id}
                query={query}
                onNavigate={close}
              />
            </>
          ) : (
            <>
              <div className="ws-group-head">Projects</div>
              {projects.length > batchSize && (
                <label className="search">
                  <Search aria-hidden />
                  <input
                    type="search"
                    aria-label="Find a site"
                    placeholder="Find a site…"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              )}
              <div className="project-options">
                {matches.map(([key, list]) => (
                  <button
                    key={key}
                    aria-current={key === site ? "true" : undefined}
                    onClick={() => show(key)}
                  >
                    <ProjectIcon {...projectIconProps(list)} size={18} />
                    <bdi className="truncate">{key}</bdi>
                    <span className="mono">{list.length}</span>
                    <ChevronRight size={15} aria-hidden />
                  </button>
                ))}
                {!matches.length && (
                  <p className="p-3 text-sm text-ink-3" role="status">
                    No matching sites
                  </p>
                )}
              </div>
            </>
          )}
          <Link
            href={selected ? projectUrl(selected) : "/routes"}
            className="picker-browse"
            onClick={close}
          >
            <Layers size={15} aria-hidden />
            {selected ? "View project" : "All projects"}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function ProjectPageSwitcher({
  id,
  name,
  site,
}: {
  id: string;
  name: string;
  site: string;
}) {
  const projects = useContext(Projects);
  const pages = projects.find(([key]) => key === site)?.[1] ?? [];
  const label = <ReportLabel pageId={id}>{name}</ReportLabel>;
  if (!pages.length) return <h1 className="min-w-0">{label}</h1>;
  const project = (
    <>
      <ProjectIcon {...projectIconProps(pages)} />
      <ReportLabel site={site}>{site}</ReportLabel>
    </>
  );
  return (
    <>
      <div className="lc-site">
        {projects.length > 1 ? (
          <Switcher id={id} site={site} start="projects" label={site}>
            {project}
          </Switcher>
        ) : (
          project
        )}
      </div>
      <span className="text-ink-4">/</span>
      <h1 className="min-w-0">
        {pages.length > 1 ? (
          <Switcher id={id} site={site} start="pages" label={name}>
            {label}
          </Switcher>
        ) : (
          label
        )}
      </h1>
    </>
  );
}
