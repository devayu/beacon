"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ImageOff,
} from "lucide-react";
import type { ScanHistory } from "@/app/dal/overview/get-last-runs";
import type { WorkspaceRoute } from "@/app/dal/routes/get-routes";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Markup } from "@/components/markup";
import { ScanControl, useRouteScan } from "@/components/dashboard/scan-button";
import { ScanTime, dateLabel } from "@/components/dashboard/scan-time";
import { impactNames, impacts, type Impact } from "@/lib/issues";
import { fixes } from "@/lib/fixes";
import { Kbd } from "./kbd";
import { Segmented } from "./segmented";
import { SevDot, SevTag } from "./severity";
import { host, pagePath } from "@/lib/url";

type Report = NonNullable<ScanHistory["report"]>;
type Finding = Report["issues"][number];
type Box = NonNullable<Finding["elements"][number]["box"]>;

const pct = (v: number, of: number) => `${(v / of) * 100}%`;


export function RouteLens({
  route,
  history,
  issueId,
}: {
  route: WorkspaceRoute;
  history: ScanHistory;
  issueId?: string;
}) {
  const router = useRouter();
  const scan = useRouteScan(route.id);
  const { runs, report } = history;
  const path = "/routes/" + route.id;
  const issues = useMemo(() => report?.issues ?? [], [report]);

  const [shown, setShown] = useState<Record<Impact, boolean>>({
    CRITICAL: true,
    SERIOUS: true,
    MODERATE: true,
    MINOR: true,
  });
  const visible = issues.filter((i) => shown[i.impact]);
  const [chosen, setChosen] = useState(issueId ?? issues[0]?.id);
  const current = visible.find((i) => i.id === chosen) ?? visible[0];
  const [el, setEl] = useState(0);
  const [mode, setMode] = useState<"pins" | "highlighted">("pins");
  const [broken, setBroken] = useState<string[]>([]);

  const view = useRef<HTMLDivElement>(null);
  const shot = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const page = issues
    .flatMap((i) => i.elements)
    .find((e) => e.box)?.box as Box | undefined;
  const pinned = !!page;
  const number = new Map(issues.map((i, n) => [i.id, n + 1]));
  const currentBox = current?.elements[el]?.box;

  const select = useCallback(
    (id: string, element = 0) => {
      setChosen(id);
      setEl(element);
      const url = new URL(window.location.href);
      url.searchParams.set("issue", id);
      window.history.replaceState(null, "", url);
    },
    [],
  );

  // Glide the capture so the spotlighted element sits in view.
  useEffect(() => {
    if (!currentBox || !view.current || !shot.current || mode !== "pins") return;
    const h = shot.current.clientHeight;
    const y = (currentBox.y / currentBox.ph) * h;
    const elH = (currentBox.h / currentBox.ph) * h;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    view.current.scrollTo({
      top: Math.max(0, y + elH / 2 - view.current.clientHeight / 2),
      behavior: reduce ? "auto" : "smooth",
    });
  }, [currentBox, mode]);

  // Keep the selected row in view in the list.
  useEffect(() => {
    listRef.current
      ?.querySelector('[aria-current="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [current?.id]);

  // J / K move between findings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(input|textarea|select)$/i.test((e.target as HTMLElement).tagName))
        return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if (k !== "j" && k !== "k") return;
      const i = visible.findIndex((v) => v.id === current?.id);
      const next = visible[(i + (k === "j" ? 1 : -1) + visible.length) % visible.length];
      if (next) {
        e.preventDefault();
        select(next.id);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, current?.id, select]);

  const counts = impacts.map((impact) => ({
    impact,
    count: issues.filter((i) => i.impact === impact).length,
  }));
  const src =
    mode === "highlighted" ? report?.violationsScreenshotUrl : report?.screenshotUrl;
  const advice = current?.analysis?.recommendation;
  const fix =
    current && (advice && advice !== current.help ? advice : fixes.get(current.ruleId));
  const localEstimate = current?.analysis?.detailedExplanation?.endsWith(
    "Priority estimated locally.",
  );

  return (
    <div className="lens-page">
      <section className="lens-canvas surface canvas-texture" aria-label="Page capture">
        <header className="lc-bar">
          <div className="min-w-0">
            <div className="lc-crumbs">
              <span className="text-ink-3 truncate">
                <bdi>{host(route.url)}</bdi>
              </span>
              <span className="text-ink-4">/</span>
              <h1 className="truncate">
                <bdi>{pagePath(route.name, route.url)}</bdi>
              </h1>
              <a
                href={route.url}
                target="_blank"
                rel="noreferrer"
                className="icon-action size-7"
                aria-label="Open page in a new tab"
              >
                <ArrowUpRight />
              </a>
            </div>
            <p className="lc-meta mono" role="status">
              {scan.busy ? (
                scan.message
              ) : report ? (
                <>
                  Captured <ScanTime date={report.createdAt} />
                  {!pinned && issues.length > 0 && " · Rescan to pin findings on the capture"}
                </>
              ) : (
                "Not scanned yet"
              )}
            </p>
          </div>
          <div className="lc-actions">
            {runs.length > 1 && report && (
              <Select
                value={report.id}
                onValueChange={(id) =>
                  router.push(id === runs[0]?.id ? path : path + "?run=" + id)
                }
              >
                <SelectTrigger aria-label="Scan run" className="lc-run">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {runs.map((r, i) => (
                    <SelectItem value={r.id} key={r.id}>
                      <span suppressHydrationWarning>
                        {dateLabel(r.createdAt)}
                        {i === 0 ? " · latest" : ""}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            <Link
              href={path + "/settings"}
              className="icon-action"
              aria-label="Schedule"
              title="Schedule"
            >
              <CalendarClock />
            </Link>
            <ScanControl scan={scan} label={report ? "Rescan" : "Scan page"} variant={report ? "secondary" : "default"} />
          </div>
        </header>
        <div className="lc-progress" aria-hidden="true">
          <i style={{ transform: `scaleX(${scan.busy ? Math.max(scan.progress, 4) / 100 : 0})` }} />
        </div>

        {report && issues.length > 0 && (
          <div className="lc-filters">
            {counts
              .filter((c) => c.count)
              .map((c) => (
                <button
                  key={c.impact}
                  className="filter-chip"
                  data-sev={c.impact}
                  aria-pressed={shown[c.impact]}
                  onClick={() => setShown((s) => ({ ...s, [c.impact]: !s[c.impact] }))}
                >
                  <SevDot impact={c.impact} />
                  {impactNames[c.impact]}
                  <b>{c.count}</b>
                </button>
              ))}
            {report.violationsScreenshotUrl && report.screenshotUrl && (
              <div className="ms-auto">
                <Segmented
                  label="Capture view"
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: "pins", label: "Pins" },
                    { value: "highlighted", label: "Highlighted" },
                  ]}
                />
              </div>
            )}
          </div>
        )}

        <div className="lc-view" ref={view} tabIndex={0} aria-label="Captured page">
          {src && !broken.includes(src) ? (
            <div
              className="lc-shot"
              ref={shot}
              style={pinned && mode === "pins" ? { aspectRatio: `${page.pw} / ${page.ph}` } : undefined}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- authenticated full-page PNG */}
              <img
                src={src}
                alt={`Capture of ${route.name}`}
                onError={() => setBroken((b) => [...b, src])}
              />
              {mode === "pins" && pinned && (
                <>
                  {currentBox && (
                    <span
                      className="lens-spot"
                      data-sev={current.impact}
                      style={{
                        left: `calc(${pct(currentBox.x, currentBox.pw)} - 5px)`,
                        top: `calc(${pct(currentBox.y, currentBox.ph)} - 5px)`,
                        width: `calc(${pct(currentBox.w, currentBox.pw)} + 10px)`,
                        height: `calc(${pct(currentBox.h, currentBox.ph)} + 10px)`,
                      }}
                    />
                  )}
                  {visible.flatMap((issue, n) =>
                    issue.elements.map((e, j) =>
                      e.box ? (
                        <button
                          key={issue.id + j}
                          className="lens-pin"
                          data-sev={issue.impact}
                          aria-current={issue.id === current?.id && j === el}
                          aria-label={`${issue.help}, element ${j + 1}`}
                          title={issue.help}
                          style={
                            {
                              left: pct(Math.min(e.box.x + e.box.w, e.box.pw - 14), e.box.pw),
                              top: pct(Math.max(e.box.y, 14), e.box.ph),
                              "--i": n,
                            } as React.CSSProperties
                          }
                          onClick={() => select(issue.id, j)}
                        >
                          {number.get(issue.id)}
                        </button>
                      ) : null,
                    ),
                  )}
                </>
              )}
              {scan.busy && <span className="lens-sweep" />}
            </div>
          ) : (
            <div className="lc-empty">
              {report ? (
                <>
                  <ImageOff />
                  <p>Capture unavailable. Rescan to take a new one.</p>
                </>
              ) : (
                <>
                  <h2>Scan this page</h2>
                  <p>
                    Beacon opens it in Chromium, runs the axe-core rules and pins each
                    barrier to the element that causes it.
                  </p>
                  <ScanControl scan={scan} label="Scan page" variant="default" />
                </>
              )}
              {scan.busy && <span className="lens-sweep" />}
            </div>
          )}
        </div>
      </section>

      <aside className="lens-drawer surface" aria-label="Findings">
        <header className="ld-head">
          <h2>
            Findings <span className="text-ink-3 font-sans font-medium">{visible.length}</span>
          </h2>
          {visible.length > 1 && (
            <span className="ld-keys flex items-center gap-1 text-[12.5px] text-ink-3">
              <Kbd>J</Kbd>
              <Kbd>K</Kbd> to move
            </span>
          )}
        </header>

        {report && !issues.length ? (
          <div className="ld-clean">
            <SevDot impact="OK" className="size-3" />
            <h3>No automated issues found</h3>
            <p>
              The axe-core rules passed. Check the page with a keyboard and a screen
              reader too, since automated rules miss many barriers.
            </p>
          </div>
        ) : !report ? (
          <p className="ld-clean text-ink-3">Findings appear here after the first scan.</p>
        ) : (
          <>
            <ul className="ld-list" ref={listRef}>
              {visible.map((i) => (
                <li key={i.id}>
                <button
                  className="ld-row"
                  data-sev={i.impact}
                  aria-current={i.id === current?.id}
                  onClick={() => select(i.id)}
                >
                  <SevDot impact={i.impact} />
                  <span className="min-w-0">
                    <b>{i.help}</b>
                    <small>
                      {i.count} {i.count === 1 ? "element" : "elements"} · {i.ruleId}
                    </small>
                  </span>
                  <span className="ld-score">
                    <span>{i.priorityScore}</span>
                    <i style={{ width: `${Math.max(i.priorityScore, 1) * 4}px` }} />
                  </span>
                </button>
                </li>
              ))}
              {!visible.length && (
                <li className="p-3 text-[13.5px] text-ink-3">
                  All severities are hidden. Turn a filter back on.
                </li>
              )}
            </ul>

            {current && (
              <article className="ld-detail rise" key={current.id} aria-labelledby="finding-title">
                <div className="flex flex-wrap gap-1.5">
                  <SevTag impact={current.impact} />
                  <span className="tag">{current.ruleId}</span>
                  <span className="tag" title={localEstimate ? "Estimated locally" : undefined}>
                    Priority {current.priorityScore}/10
                  </span>
                </div>
                <h3 id="finding-title">{current.help}</h3>
                <p>{current.analysis?.explanation || current.description}</p>
                {fix && (
                  <section>
                    <h4 className="ld-label">How to fix it</h4>
                    <p className="text-ink-2">{fix}</p>
                  </section>
                )}
                {current.elements.length > 0 && (
                  <section>
                    <div className="ld-label flex items-center justify-between">
                      <h4>
                        Element {el + 1} of {current.elements.length}
                      </h4>
                      {current.elements.length > 1 && (
                        <span className="flex gap-1">
                          <button
                            className="icon-action size-7"
                            aria-label="Previous element"
                            onClick={() =>
                              setEl((el - 1 + current.elements.length) % current.elements.length)
                            }
                          >
                            <ChevronLeft />
                          </button>
                          <button
                            className="icon-action size-7"
                            aria-label="Next element"
                            onClick={() => setEl((el + 1) % current.elements.length)}
                          >
                            <ChevronRight />
                          </button>
                        </span>
                      )}
                    </div>
                    {current.elements[el] && (
                      <>
                        <Markup html={current.elements[el].html} />
                        {current.elements[el].failureSummary && (
                          <details className="ld-details">
                            <summary>Check details</summary>
                            <p className="whitespace-pre-line">
                              {current.elements[el].failureSummary}
                            </p>
                          </details>
                        )}
                      </>
                    )}
                  </section>
                )}
                <div className="ld-actions">
                  <ScanControl scan={scan} label="Verify fix" variant="default" />
                  <Button variant="secondary" asChild>
                    <a href={current.helpUrl} target="_blank" rel="noreferrer">
                      Rule docs <ArrowUpRight />
                    </a>
                  </Button>
                </div>
              </article>
            )}
          </>
        )}
      </aside>
    </div>
  );
}
