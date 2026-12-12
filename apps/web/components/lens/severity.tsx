import { impactNames, type Impact } from "@/lib/issues";
import { cn } from "@/lib/utils";

/** Severity colour comes from data-sev. Never colour anything else by hand. */
export function SevDot({
  impact,
  className,
}: {
  impact: Impact | "OK";
  className?: string;
}) {
  return (
    <i
      aria-hidden="true"
      data-sev={impact}
      className={cn("sev-dot", className)}
    />
  );
}

export function SevTag({
  impact,
  children,
}: {
  impact: Impact;
  children?: React.ReactNode;
}) {
  return (
    <span className="sev-tag" data-sev={impact}>
      <SevDot impact={impact} />
      {impactNames[impact]}
      {children}
    </span>
  );
}

/** Up to four small dots summarising open issues by severity. */
export function SevDots({ impacts }: { impacts: Impact[] }) {
  if (!impacts.length) return null;
  return (
    <span className="inline-flex gap-[3px]" aria-hidden="true">
      {impacts.slice(0, 4).map((impact, i) => (
        <i key={i} data-sev={impact} className="sev-dot size-[5px]" />
      ))}
    </span>
  );
}
