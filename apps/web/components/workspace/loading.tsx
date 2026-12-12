export default function Loading() {
  return (
    <div role="status" className="ws-page">
      <span className="sr-only">Loading…</span>
      <div className="h-9 w-48 animate-pulse rounded-md bg-surface-2" />
      <div className="h-64 animate-pulse rounded-xl bg-surface-2" />
      <div className="h-32 animate-pulse rounded-xl bg-surface-2" />
    </div>
  );
}
