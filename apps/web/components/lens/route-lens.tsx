"use client";
import Link from "next/link";
import { animate } from "motion";
import { findingZoom, pinPlacement } from "@/lib/pin-placement";
import { motionTiming } from "@/lib/motion";
import { toggleFindings } from "@/components/workspace/toggle-panel";
import { useRouter } from "next/navigation";
import { useReducedMotion } from "motion/react";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ImageOff,
  Minus,
  PanelRightClose,
  PanelRightOpen,
  Plus,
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
import { PageSettings, type ProfileOption } from "./page-settings";
import { LensDetails, LensReview, RunNote, TriageLine } from "./report-extras";
import { ListenBar, Transcript, useListening } from "./listen";
import { ListenLight } from "./listen-light";
import { Measured } from "./measured";
import { criterion, isViewport, viewports } from "@beacon/core";
import { useCan } from "@/components/kit/form";
import { ElementPicker } from "./element-picker";
import { Kbd } from "./kbd";
import { ReededGlass } from "./reeded-glass";
import { Segmented } from "./segmented";
import { SevDot, SevTag } from "./severity";
import { host, pagePath, projectUrl } from "@/lib/url";
import { ProjectPageSwitcher } from "@/components/workspace/project-index";

type Report = NonNullable<ScanHistory["report"]>;
type Finding = Report["issues"][number];
type Box = NonNullable<Finding["elements"][number]["box"]>;

const pct = (v: number, of: number) => `${(v / of) * 100}%`;

function boxBounds(box: Box, padding = 0) {
  return {
    left: `calc(${pct(box.x, box.pw)} - ${padding}px)`,
    top: `calc(${pct(box.y, box.ph)} - ${padding}px)`,
    width: `calc(${pct(box.w, box.pw)} + ${padding * 2}px)`,
    height: `calc(${pct(box.h, box.ph)} + ${padding * 2}px)`,
  };
}

function firstLocation(issue: Finding) {
  return Math.max(
    0,
    issue.elements.findIndex((item) => item.box),
  );
}

const factorLabels = [
  ["impact", "User impact"],
  ["reach", "Reach"],
  ["frequency", "Frequency"],
  ["legalRisk", "Compliance risk"],
  ["reuseFactor", "Component reuse"],
  ["effort", "Ease of fix"],
] as const;

function FindingAnalysis({ finding, fix }: { finding: Finding; fix?: string }) {
  const { analysis, description, help } = finding;
  if (!analysis) return null;
  const {
    factors,
    detailedExplanation,
    plainRecommendation,
    priority,
    localEstimate,
  } = analysis;
  const summary = analysis.explanation || description;
  const detail =
    !localEstimate &&
    detailedExplanation !== summary &&
    detailedExplanation !== description
      ? detailedExplanation
      : undefined;
  const suggestion =
    plainRecommendation &&
    ![help, fix, summary, detail].includes(plainRecommendation)
      ? plainRecommendation
      : undefined;
  const rows = factorLabels.flatMap(([key, label]) => {
    const factor = factors?.[key];
    return factor ? [{ label, ...factor }] : [];
  });
  if (!detail && !suggestion && !rows.length) return null;

  return (
    <details className="ld-analysis" open>
      <summary>
        <strong>
          {localEstimate
            ? "Local estimate"
            : detailedExplanation
              ? "AI analysis"
              : "Priority breakdown"}
        </strong>
        {priority && (
          <span>
            {priority[0]}
            {priority.slice(1).toLowerCase()} priority
          </span>
        )}
        <ChevronDown size={16} aria-hidden />
      </summary>
      {detail && <p>{detail}</p>}
      {suggestion && <p>{suggestion}</p>}
      {rows.length > 0 && (
        <dl aria-label="Priority factors">
          {rows.map(({ label, score, reasoning }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd className="mono">
                <span className="ld-meter" aria-hidden>
                  <span style={{ width: pct(score, 10) }} />
                </span>
                {score}/10
              </dd>
              {reasoning && <dd>{reasoning}</dd>}
            </div>
          ))}
        </dl>
      )}
    </details>
  );
}

export function RouteLens({
  route,
  history,
  issueId,
  profiles = [],
  visitorPath,
}: {
  route: WorkspaceRoute;
  history: ScanHistory;
  issueId?: string;
  profiles?: ProfileOption[];
  /** Set for a visitor without an account: the report's own address. Project
   * links, settings and rescans need an account, so they're left out. */
  visitorPath?: string;
}) {
  const router = useRouter();
  const still = !!useReducedMotion();
  const canScan = useCan("scan");
  const scan = useRouteScan(route.id, route, { follow: true, visitorPath });
  const { runs, report } = history;
  const latest = runs.find((run) => run.main) ?? runs[0];
  const { reading = null, id: reportId, humanVoice } = report ?? {};
  const listening = useListening(reading, reportId, humanVoice);
  const stopListening = listening.close;
  const listeningNow = useRef(false);
  // The other screen sizes and environments scanned at the same time.
  const siblings = runs.filter(
    (run) =>
      report &&
      run.id !== report.id &&
      run.environmentId === report.environmentId &&
      run.viewport !== report.viewport &&
      Math.abs(run.createdAt.getTime() - report.createdAt.getTime()) < 5000,
  );
  const path = "/routes/" + route.id;
  const site = route.projectHost ?? host(route.url);
  const issues = useMemo(() => report?.issues ?? [], [report]);

  const [shown, setShown] = useState<Record<Impact, boolean>>({
    CRITICAL: true,
    SERIOUS: true,
    MODERATE: true,
    MINOR: true,
  });
  const visible = issues.filter((i) => shown[i.impact]);
  const [chosen, setChosen] = useState(issueId);
  const [detailOpen, setDetailOpen] = useState(!!issueId);
  const current = visible.find((i) => i.id === chosen) ?? visible[0];
  const [element, setElement] = useState<number | null>(null);
  const el = element ?? (current ? firstLocation(current) : 0);
  const [mode, setMode] = useState<"pins" | "highlighted">("pins");
  const [broken, setBroken] = useState<string[]>([]);

  const [findingsOpen, setFindingsOpen] = useState(!!report);
  const [overviewZoom, setOverviewZoom] = useState<number | null>(null);
  const [detailZoom, setDetailZoom] = useState<number | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [autoZoom, setAutoZoom] = useState(100);
  const [shotWidth, setShotWidth] = useState(0);
  const view = useRef<HTMLDivElement>(null);
  const shot = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const detail = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const showDetail = detailOpen && !!current && !listening.open;

  const page = issues.flatMap((i) => i.elements).find((e) => e.box)?.box as
    | Box
    | undefined;
  const pinned = !!page;
  const number = new Map(issues.map((i, n) => [i.id, n + 1]));
  const currentBox = chosen ? current?.elements[el]?.box : undefined;
  const focusBox = showDetail ? currentBox : undefined;
  const placePin = pinPlacement(shotWidth, focusBox);
  const scale = focusBox
    ? (detailZoom ??
      findingZoom(focusBox, viewportSize.width, viewportSize.height))
    : (overviewZoom ?? autoZoom);
  const setZoom = focusBox ? setDetailZoom : setOverviewZoom;
  const beforeZoom = useRef<DOMRect | undefined>(undefined);

  // A settings save refreshes the report with new box objects. Recenter
  // only if the selected coordinates actually changed.
  const centerX = focusBox ? (focusBox.x + focusBox.w / 2) / focusBox.pw : 0.5;
  const centerY = currentBox
    ? (currentBox.y + currentBox.h / 2) / currentBox.ph
    : 0;

  const select = useCallback((id: string, element: number | null = null) => {
    stopListening();
    beforeZoom.current = shot.current?.getBoundingClientRect();
    setDetailZoom(null);
    setChosen(id);
    setElement(element);
    setDetailOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.set("issue", id);
    window.history.replaceState(null, "", url);
  }, [stopListening]);

  function selectElement(index: number) {
    if (current) select(current.id, index);
  }

  // Use the same bitmap for both overlays. Legacy reports without boxes
  // can still show their pre-rendered highlighted image.
  const src =
    !pinned && mode === "highlighted"
      ? report?.violationsScreenshotUrl
      : report?.screenshotUrl;
  const hasCapture = !!src && !broken.includes(src);

  // Keep every pin inside the initial frame, even on short, wide pages.
  const extent = useMemo(() => {
    let farthest = 0;
    for (const issue of issues) {
      for (const { box } of issue.elements) {
        if (!box) continue;
        farthest = Math.max(farthest, Math.abs((box.x + box.w) / box.pw - 0.5));
      }
    }
    return farthest;
  }, [issues]);

  // Let short captures fill more of the desktop canvas. On narrow screens the
  // canvas is sized by its contents, so always start at the full page width.
  useEffect(() => {
    const viewport = view.current;
    const image = shot.current?.querySelector("img");
    if (!viewport || !image) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry || !image.naturalHeight) return;
      const { width, height } = entry.contentRect;
      setViewportSize({ width, height });
      const ratio = image.naturalWidth / image.naturalHeight;
      const fit =
        width && matchMedia("(min-width: 1024px)").matches
          ? Math.round((height * ratio * 100) / width)
          : 100;
      const limit =
        extent && width
          ? Math.floor(((width / 2 - 26) * 100) / (extent * width))
          : 140;
      setAutoZoom(Math.max(100, Math.min(140, limit, fit)));
    });
    function measure() {
      if (viewport) observer.observe(viewport);
    }
    if (image.complete) measure();
    else image.addEventListener("load", measure);
    return () => {
      image.removeEventListener("load", measure);
      observer.disconnect();
    };
  }, [src, extent]);

  useLayoutEffect(() => {
    listeningNow.current = listening.open;
  }, [listening.open]);
  // A new capture is on its way, so what was heard is about to be old.
  useEffect(() => {
    if (scan.busy) stopListening();
  }, [scan.busy, stopListening]);

  useLayoutEffect(() => {
    const viewport = view.current;
    const capture = shot.current;
    if (!viewport || !capture) return;
    const previous = beforeZoom.current;
    beforeZoom.current = undefined;
    function center() {
      if (!viewport || !capture) return;
      setShotWidth(capture.clientWidth);
      // While listening, the reader decides what is in view.
      if (listeningNow.current) return;
      viewport.scrollTo({
        left:
          capture.offsetLeft +
          centerX * capture.clientWidth -
          viewport.clientWidth / 2,
        top:
          capture.offsetTop +
          centerY * capture.clientHeight -
          viewport.clientHeight / 2,
        behavior: "instant",
      });
    }
    center();
    const observer = new ResizeObserver(center);
    observer.observe(capture);
    observer.observe(viewport);

    // Lay out the destination once. Animate from the old frame without resizing
    // a full-page bitmap or recalculating all pin positions on every frame.
    let motion;
    if (
      previous &&
      capture.clientWidth &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const frame = capture.getBoundingClientRect();
      const dx = previous.left - frame.left;
      const dy = previous.top - frame.top;
      if (Math.abs(dy) < viewport.clientHeight * 2) {
        motion = animate(
          capture,
          {
            transform: [
              `translate(${dx}px, ${dy}px) scale(${previous.width / frame.width})`,
              "translate(0px, 0px) scale(1)",
            ],
          },
          motionTiming("panel"),
        );
      }
    }
    const transition = motion;
    return () => {
      observer.disconnect();
      transition?.cancel();
    };
  }, [centerX, centerY, src, scale, chosen, el, showDetail]);

  // Only scroll the list, never the whole mobile report.
  useEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector('[aria-current="true"]');
    if (!list || !row || !findingsOpen) return;
    const bounds = list.getBoundingClientRect();
    const item = row.getBoundingClientRect();
    if (item.top < bounds.top) list.scrollTop += item.top - bounds.top;
    else if (item.bottom > bounds.bottom)
      list.scrollTop += item.bottom - bounds.bottom;
  }, [current?.id, findingsOpen, showDetail]);

  useEffect(() => {
    const content = showDetail ? detail.current : listRef.current;
    if (!content || matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const slide = animate(
      content,
      {
        opacity: [0, 1],
        transform: [
          `translateX(${showDetail ? 12 : -12}px)`,
          "translateX(0px)",
        ],
      },
      motionTiming("fast"),
    );
    return () => slide.stop();
  }, [showDetail]);

  function showList() {
    beforeZoom.current = shot.current?.getBoundingClientRect();
    setDetailOpen(false);
    requestAnimationFrame(() =>
      listRef.current
        ?.querySelector<HTMLButtonElement>('[aria-current="true"]')
        ?.focus({ preventScroll: true }),
    );
  }

  const moveFinding = useCallback(
    (step: number) => {
      const index = visible.findIndex((issue) => issue.id === current?.id);
      const next = visible[(index + step + visible.length) % visible.length];
      if (next) select(next.id);
    },
    [visible, current?.id, select],
  );

  // J / K move between findings.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (/^(input|textarea|select)$/i.test((e.target as HTMLElement).tagName))
        return;
      if (document.querySelector('[role="dialog"]')) return;
      const k = e.key.toLowerCase();
      if ((k !== "j" && k !== "k") || listeningNow.current) return;
      if (!visible.length) return;
      e.preventDefault();
      moveFinding(k === "j" ? 1 : -1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible.length, moveFinding]);

  const counts = impacts.map((impact) => ({
    impact,
    count: issues.filter((i) => i.impact === impact).length,
  }));
  const advice = current?.analysis?.recommendation;
  const fix =
    current &&
    (advice && advice !== current.help ? advice : fixes.get(current.ruleId));

  return (
    <div className="lens-page" data-findings={findingsOpen}>
      <section
        className="lens-canvas surface canvas-texture"
        data-listen={listening.open ? "open" : reading ? "ready" : undefined}
        aria-label="Page capture"
      >
        <header className="lc-bar">
          <div className="min-w-0">
            <div className="lc-crumbs">
              {visitorPath ? (
                <h1 className="truncate">
                  <bdi>{route.name}</bdi>
                </h1>
              ) : (
                <>
                  <Link
                    href={projectUrl(route.projectId, route.id)}
                    className="lc-project"
                    aria-label={`Back to ${site}`}
                  >
                    <ArrowLeft size={15} />
                  </Link>
                  <ProjectPageSwitcher
                    site={site}
                    id={route.id}
                    name={pagePath(route.name, route.url)}
                  />
                </>
              )}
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
            <p className="lc-meta" role="status">
              {scan.busy || scan.paused ? (
                scan.message
              ) : report ? (
                <>
                  Captured <ScanTime date={report.createdAt} />
                  {!visitorPath && <RunNote report={report} routeId={route.id} />}
                  {!pinned &&
                    issues.length > 0 &&
                    " · Rescan to pin findings on the capture"}
                </>
              ) : (
                "Not scanned yet"
              )}
            </p>
          </div>
          <div className="lc-actions">
            {report && siblings.length > 0 && (
              <Segmented
                label="Screen size"
                value={report.id}
                onChange={(id) => router.push(id === latest?.id ? path : path + "?run=" + id)}
                options={[report, ...siblings]
                  .filter((run, i, all) => all.findIndex((other) => other.viewport === run.viewport) === i)
                  .sort((a, b) => Object.keys(viewports).indexOf(a.viewport) - Object.keys(viewports).indexOf(b.viewport))
                  .map((run) => ({ value: run.id, label: isViewport(run.viewport) ? viewports[run.viewport].name : run.viewport }))}
              />
            )}
            {runs.length > 1 && report && (
              <Select
                value={report.id}
                onValueChange={(id) =>
                  router.push(id === latest?.id ? path : path + "?run=" + id)
                }
              >
                <SelectTrigger aria-label="Scan run" className="lc-run">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {runs.map((r) => (
                    <SelectItem value={r.id} key={r.id}>
                      <span suppressHydrationWarning>
                        {dateLabel(r.createdAt)}
                        {[
                          r.viewport !== "desktop" && isViewport(r.viewport) && viewports[r.viewport].name,
                          r.environment,
                          r.id === latest?.id && "latest",
                        ]
                          .filter(Boolean)
                          .map((part) => " · " + part)
                          .join("")}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {!visitorPath && <PageSettings route={route} profiles={profiles} />}
            {report && (
              <>
                {!visitorPath && canScan && (
                  <ScanControl scan={scan} label="Rescan" variant="secondary" />
                )}
                <Button
                  variant="secondary"
                  aria-label={`${findingsOpen ? "Hide" : "Show"} ${listening.open ? "transcript" : "findings"}`}
                  aria-expanded={findingsOpen}
                  aria-controls="report-findings"
                  onClick={() =>
                    toggleFindings(() => setFindingsOpen((open) => !open))
                  }
                >
                  {findingsOpen ? <PanelRightClose /> : <PanelRightOpen />}
                  {listening.open ? "Transcript" : "Findings"}
                </Button>
              </>
            )}
          </div>
        </header>
        <div className="lc-progress" aria-hidden="true">
          <i
            style={{
              transform: `scaleX(${scan.busy ? Math.max(scan.progress, 4) / 100 : 0})`,
            }}
          />
        </div>

        {report && (issues.length > 0 || hasCapture) && (
          <div className="lc-filters">
            {counts
              .filter((c) => c.count)
              .map((c) => (
                <button
                  key={c.impact}
                  className="filter-chip"
                  data-sev={c.impact}
                  aria-pressed={shown[c.impact]}
                  onClick={() => {
                    stopListening();
                    setElement(null);
                    if (current?.impact === c.impact) setDetailOpen(false);
                    setShown((s) => ({ ...s, [c.impact]: !s[c.impact] }));
                  }}
                >
                  <SevDot impact={c.impact} />
                  {impactNames[c.impact]}
                  <b>{c.count}</b>
                </button>
              ))}
            <div className="lc-tools">
              {issues.length > 0 &&
                (pinned || report.violationsScreenshotUrl) &&
                report.screenshotUrl && (
                  <Segmented
                    label="Capture view"
                    value={mode}
                    onChange={(next) => {
                      stopListening();
                      setMode(next);
                    }}
                    options={[
                      { value: "pins", label: "Pins" },
                      { value: "highlighted", label: "Highlighted" },
                    ]}
                  />
                )}
              {hasCapture && (
                <div className="lc-zoom" role="group" aria-label="Capture zoom">
                  <button
                    className="icon-action"
                    aria-label="Zoom out"
                    disabled={scale <= 100}
                    onClick={() => setZoom(Math.max(100, scale - 25))}
                  >
                    <Minus />
                  </button>
                  <button
                    title="Fit to width"
                    aria-label={`Fit to width, currently ${scale}%`}
                    onClick={() => setZoom(100)}
                  >
                    {scale}%
                  </button>
                  <button
                    className="icon-action"
                    aria-label="Zoom in"
                    disabled={scale >= 300}
                    onClick={() => setZoom(Math.min(300, scale + 25))}
                  >
                    <Plus />
                  </button>
                </div>
              )}
            </div>
          </div>
        )}

        {!findingsOpen && current && chosen && !listening.open && (
          <div className="lc-selection">
            <span className="finding-pin" data-sev={current.impact}>
              {number.get(current.id)}
            </span>
            <span className="truncate">{current.help}</span>
            <ElementPicker
              elements={current.elements}
              index={el}
              onChange={selectElement}
            />
          </div>
        )}
        <div
          className="lc-view"
          ref={view}
          tabIndex={0}
          aria-label="Captured page"
        >
          {hasCapture ? (
            <div
              className="lc-shot"
              ref={shot}
              style={{
                width: `${scale}%`,
                aspectRatio: pinned ? `${page.pw} / ${page.ph}` : undefined,
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- authenticated full-page capture */}
              <img
                src={src}
                fetchPriority="high"
                alt={`Capture of ${route.name}`}
                onError={() => setBroken((b) => [...b, src])}
              />
              {pinned &&
                mode === "highlighted" &&
                (showDetail ? [current] : visible).flatMap((issue) =>
                  issue.elements.map(({ box }, index) =>
                    box ? (
                      <button
                        key={`${issue.id}-${index}`}
                        className="lens-outline"
                        style={boxBounds(box, 1)}
                        data-sev={issue.impact}
                        aria-label={`${issue.help}, element ${index + 1}`}
                        title={issue.help}
                        tabIndex={-1}
                        onClick={() => select(issue.id, index)}
                      />
                    ) : null,
                  ),
                )}
              {current && currentBox && (
                <span
                  key={current.id + "-" + el}
                  className="lens-spot"
                  data-sev={current.impact}
                  style={boxBounds(currentBox, 4)}
                />
              )}
              {pinned &&
                mode === "pins" &&
                visible.map((issue, n) => {
                  const active = issue.id === current?.id;
                  const index = active ? el : firstLocation(issue);
                  const box = issue.elements[index]?.box;
                  if (!box) return null;
                  const label = `${issue.help}, element ${index + 1} of ${issue.elements.length}`;
                  const { leader, ...position } = placePin(box);
                  return (
                    <Fragment key={issue.id}>
                      {leader && (
                        <span
                          aria-hidden
                          className="pin-leader"
                          data-sev={issue.impact}
                          style={{ ...position, ...leader }}
                        />
                      )}
                      <button
                        className="lens-pin"
                        data-sev={issue.impact}
                        aria-current={active && !!chosen}
                        aria-label={label}
                        title={label}
                        style={{
                          ...position,
                          animationDelay: `${Math.min(n, 5) * 60}ms`,
                        }}
                        onClick={() => select(issue.id, index)}
                      >
                        {number.get(issue.id)}
                      </button>
                    </Fragment>
                  );
                })}
              {listening.open && listening.player && (
                <ListenLight player={listening.player} view={view} still={still} />
              )}
              <ReededGlass
                state={scan.busy ? "scan" : scan.paused ? "frost" : "off"}
                flutes={28}
              />
            </div>
          ) : (
            <div className="lc-empty">
              {report ? (
                <>
                  <ImageOff />
                  <p>
                    Capture unavailable.
                    {!visitorPath && " Rescan to take a new one."}
                  </p>
                </>
              ) : (
                <>
                  <h2>
                    {scan.paused
                      ? "Scan paused"
                      : scan.busy
                        ? "Scanning this page…"
                        : "Scan this page"}
                  </h2>
                  <p>
                    Beacon opens it in Chromium, runs the axe-core rules and
                    pins each barrier to the element that causes it.
                  </p>
                  {!visitorPath && route.error && !scan.busy && (
                    <p className="note">{route.error}</p>
                  )}
                  {!visitorPath && canScan && (
                    <ScanControl
                      scan={scan}
                      label="Scan page"
                      variant="default"
                    />
                  )}
                </>
              )}
              <ReededGlass
                state={scan.busy && !report ? "load" : "off"}
                flutes={28}
                className="reeded-under"
              />
            </div>
          )}
        </div>
        {report && !scan.busy && <ListenBar listening={listening} />}
      </section>

      <aside
        id="report-findings"
        hidden={!findingsOpen}
        className="lens-drawer surface"
        aria-label={listening.open ? "What was heard" : "Findings"}
      >
        <header className="ld-head">
          {listening.open ? (
            <>
              <h2>What was heard</h2>
              <span className="ld-keys flex items-center gap-1 text-[12.5px] text-ink-3">
                <Kbd>J</Kbd>
                <Kbd>K</Kbd> to move
              </span>
            </>
          ) : showDetail ? (
            <>
              <button ref={back} className="ld-back" onClick={showList}>
                <ArrowLeft size={16} /> All findings
              </button>
              <div className="ld-pager">
                <span aria-live="polite">
                  {visible.indexOf(current) + 1} of {visible.length}
                </span>
                <button
                  className="icon-action"
                  disabled={visible.length < 2}
                  aria-label="Previous finding"
                  onClick={() => moveFinding(-1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  className="icon-action"
                  disabled={visible.length < 2}
                  aria-label="Next finding"
                  onClick={() => moveFinding(1)}
                >
                  <ChevronRight />
                </button>
              </div>
            </>
          ) : (
            <>
              <h2>
                Findings{" "}
                <span className="text-ink-3 font-sans font-medium">
                  {visible.length}
                </span>
              </h2>
              {visible.length > 1 && (
                <span className="ld-keys flex items-center gap-1 text-[12.5px] text-ink-3">
                  <Kbd>J</Kbd>
                  <Kbd>K</Kbd> to move
                </span>
              )}
            </>
          )}
        </header>

        {listening.open && listening.player ? (
          <Transcript player={listening.player} visitor={!!visitorPath} />
        ) : report && !issues.length ? (
          <div className="ld-scroll">
            <div className="ld-clean">
              <SevDot impact="OK" className="size-3" />
              <h3>No automated issues found</h3>
              <p>
                {report.reading?.state === "done"
                  ? "The axe-core rules passed. Hear what a screen reader says on the capture, then try the page with a keyboard. Automated checks miss some barriers."
                  : "The axe-core rules passed. Check the page with a keyboard and a screen reader too, since automated rules miss many barriers."}
              </p>
            </div>
            <LensReview rules={report.review} />
            <LensDetails route={route} report={report} visitor={!!visitorPath} />
          </div>
        ) : !report ? (
          <p className="ld-clean text-ink-3">
            Findings appear here after the first scan.
          </p>
        ) : (
          <>
            <ul className="ld-list" ref={listRef} hidden={showDetail}>
              {visible.map((i) => (
                <li key={i.id}>
                  <button
                    className="ld-row"
                    data-sev={i.impact}
                    aria-current={i.id === current?.id}
                    onClick={() => {
                      select(i.id);
                      requestAnimationFrame(() =>
                        back.current?.focus({ preventScroll: true }),
                      );
                    }}
                  >
                    <span className="finding-pin mono">{number.get(i.id)}</span>
                    <span className="min-w-0">
                      <b>{i.help}</b>
                      <small>
                        {impactNames[i.impact]} · {i.count}{" "}
                        {i.count === 1 ? "element" : "elements"} · {i.ruleId}
                      </small>
                    </span>
                    <span className="ld-score">
                      <span>{i.priorityScore}</span>
                      <i
                        style={{
                          width: `${Math.max(i.priorityScore, 1) * 4}px`,
                        }}
                      />
                    </span>
                  </button>
                </li>
              ))}
              {!visible.length && (
                <li className="p-3 text-[13.5px] text-ink-3">
                  All severities are hidden. Turn a filter back on.
                </li>
              )}
              <li>
                <LensReview rules={report.review} />
                <LensDetails route={route} report={report} visitor={!!visitorPath} />
              </li>
            </ul>

            {showDetail && (
              <article
                ref={detail}
                className="ld-detail"
                key={current.id}
                aria-labelledby="finding-title"
              >
                <div className="ld-scroll">
                  <div className="ld-tags">
                    <SevTag impact={current.impact} />
                    <span className="mono text-ink-3">{current.ruleId}</span>
                    <span
                      className="tag"
                      title={
                        current.analysis?.localEstimate
                          ? "Estimated locally"
                          : undefined
                      }
                    >
                      <span className="sr-only">Priority </span>
                      {current.priorityScore}/10
                    </span>
                  </div>
                  <h3 id="finding-title">{current.help}</h3>
                  <p>{current.analysis?.explanation || current.description}</p>
                  {current.criteria.length > 0 && (
                    <p className="ld-criteria">
                      {current.criteria.map((id) => (
                        <span key={id} className="tag" title={criterion(id)?.name}>
                          WCAG {id} {criterion(id)?.level}
                        </span>
                      ))}
                    </p>
                  )}
                  {!visitorPath && current.issue && (
                    <TriageLine issue={current.issue} />
                  )}
                  {fix && (
                    <section>
                      <h4 className="ld-label">How to fix it</h4>
                      <p className="text-ink-2">{fix}</p>
                    </section>
                  )}
                  {current.elements.length > 0 && (
                    <section>
                      <div className="ld-label flex items-center justify-between">
                        <h4>Affected element</h4>
                        <ElementPicker
                          elements={current.elements}
                          index={el}
                          onChange={selectElement}
                        />
                      </div>
                      {current.elements[el] && (
                        <>
                          {!currentBox && (
                            <p>Position unavailable for this element.</p>
                          )}
                          {current.elements[el].state && (
                            <p>Seen after: {current.elements[el].state}</p>
                          )}
                          <Measured
                            data={current.elements[el].checkData}
                            summary={current.elements[el].failureSummary}
                          />
                          <Markup key={el} html={current.elements[el].html} />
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
                  <FindingAnalysis finding={current} fix={fix} />
                </div>
                <div className="ld-actions">
                  {!visitorPath && canScan && !scan.canToggle && (
                    <ScanControl
                      scan={{ ...scan, scan: scan.verify }}
                      label="Verify fix"
                      variant="default"
                    />
                  )}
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
