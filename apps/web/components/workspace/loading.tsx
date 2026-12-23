const widths = [42, 30, 52, 36, 46];

/** A panel with a list in it, drawn quietly while the real one loads. */
export function LoadingPanel() {
  return (
    <div role="status" className="loading-panel surface">
      <span className="sr-only">Loading…</span>
      <i className="skeleton" data-title />
      {widths.map((width) => (
        <div key={width}>
          <span>
            <i className="skeleton" style={{ width: width + "%" }} />
            <i className="skeleton" data-small style={{ width: width / 2 + "%" }} />
          </span>
          <i className="skeleton" data-end />
        </div>
      ))}
    </div>
  );
}

export default function Loading() {
  return (
    <div className="ws-page">
      <i className="skeleton loading-heading" aria-hidden />
      <LoadingPanel />
    </div>
  );
}
