import Link from "next/link";
import { ArrowUpRight, ChevronRight } from "lucide-react";
import { impacts, scoreLabel, statusNames, type Impact, type IssueStatus } from "@beacon/core";
import { SevDot } from "@/components/lens/severity";
import { impactNames } from "@/lib/issues";
import { cn } from "@/lib/utils";

export function PageHead({
  title,
  detail,
  crumbs,
  children,
}: {
  title: React.ReactNode;
  detail?: React.ReactNode;
  crumbs?: { label: string; href: string }[];
  children?: React.ReactNode;
}) {
  return (
    <header className="ws-heading">
      <div className="min-w-0">
        {crumbs && <Crumbs items={crumbs} />}
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {children && <div className="ws-heading-actions">{children}</div>}
    </header>
  );
}

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="crumbs">
      <ol>
        {items.map(({ label, href }) => (
          <li key={label}>
            {href ? <Link href={href}>{label}</Link> : <span aria-current="page">{label}</span>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Panel({
  title,
  detail,
  action,
  children,
  className,
  flush,
  id,
}: {
  title?: React.ReactNode;
  detail?: React.ReactNode;
  action?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
  /** For lists that bring their own padding. */
  flush?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className={cn("panel surface", className)} data-flush={flush}>
      {title && (
        <header className="panel-head">
          <div className="min-w-0">
            <h2>{title}</h2>
            {detail && <p>{detail}</p>}
          </div>
          {action}
        </header>
      )}
      {children}
    </section>
  );
}

export function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="quiet-link flex-none">
      {children} <ArrowUpRight aria-hidden />
    </Link>
  );
}

/** One number. With an address it opens what the number counts. */
export function Stat({
  label,
  value,
  detail,
  href,
  sev,
}: {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  href?: string;
  sev?: Impact | "OK";
}) {
  const body = (
    <>
      <span className="stat-label">
        {sev && <SevDot impact={sev} />}
        {label}
        {href && <ArrowUpRight size={15} aria-hidden />}
      </span>
      <b>{value}</b>
      {detail && <small>{detail}</small>}
    </>
  );
  return href ? (
    <Link href={href} className="stat surface">
      {body}
    </Link>
  ) : (
    <div className="stat surface">{body}</div>
  );
}

const tone = (score: number) =>
  ({ Good: "OK", Fair: "MODERATE", Poor: "SERIOUS", Failing: "CRITICAL" })[scoreLabel(score)];

export function Score({ value, label }: { value: number | null; label?: boolean }) {
  if (value === null) return <span className="score text-ink-3">{label ? "Not scored" : "–"}</span>;
  return (
    <span className="score" data-sev={tone(value)}>
      {label && <SevDot impact={tone(value) as Impact | "OK"} />}
      <b>{value}</b>
      {/* The scale tells a score apart from the counts beside it. */}
      {label ? <span>{scoreLabel(value)}</span> : <small>/100<span className="sr-only">, {scoreLabel(value)}</span></small>}
    </span>
  );
}

export function ScoreRing({ value, size = 148 }: { value: number | null; size?: number }) {
  const radius = 54;
  const length = 2 * Math.PI * radius;
  return (
    <div className="score-ring" style={{ width: size }} data-sev={value === null ? undefined : tone(value)}>
      <svg viewBox="0 0 120 120" aria-hidden>
        <circle cx="60" cy="60" r={radius} className="ring-track" />
        {!!value && (
          <circle
            cx="60"
            cy="60"
            r={radius}
            className="ring-value"
            strokeDasharray={`${(length * value) / 100} ${length}`}
          />
        )}
      </svg>
      <p>
        <b>{value ?? "–"}</b>
        <span>{value === null ? "Not scored" : scoreLabel(value)}</span>
      </p>
    </div>
  );
}

export type Counts = Partial<Record<Impact, number>>;
export function SevCounts({ counts, empty = "None open", scanned = true }: { counts: Counts; empty?: string; scanned?: boolean }) {
  if (!scanned) return <span className="text-[13px] text-ink-4">Not scanned</span>;
  const shown = impacts.filter((impact) => counts[impact]);
  if (!shown.length)
    return (
      <span className="page-count" data-sev="OK">
        <SevDot impact="OK" /> {empty}
      </span>
    );
  return (
    <span className="flex flex-wrap items-center gap-3">
      {shown.map((impact) => (
        <span key={impact} className="page-count" data-sev={impact} title={impactNames[impact]}>
          <SevDot impact={impact} />
          <b>{counts[impact]}</b>
          <span className="sr-only">{impactNames[impact].toLowerCase()}</span>
        </span>
      ))}
    </span>
  );
}

/** Rows of one measure. The bar repeats the number beside it. */
export function BarList({
  rows,
  empty,
}: {
  rows: { key: string; label: React.ReactNode; value: number; href?: string; sev?: Impact; note?: string }[];
  empty: string;
}) {
  if (!rows.length) return <p className="panel-empty">{empty}</p>;
  const most = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className="bar-list">
      {rows.map(({ key, label, value, href, sev, note }) => {
        const body = (
          <>
            <span className="bar-label">
              {sev && <SevDot impact={sev} />}
              <span className="truncate">{label}</span>
              {note && <small>{note}</small>}
            </span>
            <b className="mono">{value}</b>
            <span className="bar-track" aria-hidden>
              {value > 0 && <i data-sev={sev} style={{ width: `${(value / most) * 100}%` }} />}
            </span>
          </>
        );
        return <li key={key}>{href ? <Link href={href}>{body}</Link> : <div>{body}</div>}</li>;
      })}
    </ul>
  );
}

const closed: IssueStatus[] = ["RESOLVED", "ACCEPTED_RISK", "FALSE_POSITIVE"];
export function StatusTag({ status }: { status: IssueStatus }) {
  return (
    <span className="tag" data-closed={closed.includes(status)}>
      {statusNames[status]}
    </span>
  );
}

export function Empty({
  title,
  children,
  action,
}: {
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="surface empty">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {action}
    </div>
  );
}

export function RowArrow() {
  return <ChevronRight className="row-arrow" aria-hidden />;
}

/** Label, control and hint, tied together for screen readers by the label. */
export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("field", className)}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <small>{hint}</small>}
    </label>
  );
}

export function plural(count: number, one: string, many = one + "s") {
  return `${count.toLocaleString("en")} ${count === 1 ? one : many}`;
}
