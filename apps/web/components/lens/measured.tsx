import { measured } from "@/lib/measured";

/** Colours shown as small squares beside their values. */
function withSwatches(value: string) {
  return value.split(/(#[\da-f]{6}\b)/i).map((part, index) =>
    /^#[\da-f]{6}$/i.test(part) ? (
      <span key={index} className="swatch">
        <i style={{ background: part }} aria-hidden /> {part}
      </span>
    ) : (
      part
    ),
  );
}

export function Measured({ data, summary }: { data?: Record<string, unknown>; summary?: string }) {
  const result = measured(data, summary);
  if (!result) return null;
  return (
    <dl className="measured well">
      {result.expected && (
        <div>
          <dt>Expected</dt>
          <dd>{result.expected}</dd>
        </div>
      )}
      <div>
        <dt>Observed</dt>
        <dd>{withSwatches(result.observed)}</dd>
      </div>
    </dl>
  );
}
