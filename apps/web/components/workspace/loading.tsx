const ROWS = 7;

/** Loading: plain placeholder rows shaped like the list that's coming,
 *  with one soft shimmer passing over them. */
export default function Loading() {
  return (
    <div role="status" className="ws-page">
      <span className="sr-only">Loading…</span>
      <div className="skeleton h-9 w-48 rounded-md" />
      <div className="grid gap-3">
        {Array.from({ length: ROWS }, (_, i) => (
          <div key={i} className="skeleton h-14 rounded-lg" />
        ))}
      </div>
    </div>
  );
}
