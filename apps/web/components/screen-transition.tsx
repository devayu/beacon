"use client";

import { ViewTransition } from "react";

// Share the screen across navigations. In-place changes like filtering a
// list or selecting a finding should never animate the entire report.
export function ScreenTransition({ children }: { children: React.ReactNode }) {
  return (
    <ViewTransition name="beacon-screen" update="none">
      {children}
    </ViewTransition>
  );
}

// Share only paired labels. Unrelated cards should fade with their screen.
export function ReportLabel({
  site,
  pageId,
  children,
}: {
  children: React.ReactNode;
} & ({ site: string; pageId?: never } | { site?: never; pageId: string })) {
  const name = site
    ? "site-" + site.replace(/[^a-z0-9-]/gi, (c) => "_" + c.charCodeAt(0) + "_")
    : "page-" + pageId;
  return (
    <ViewTransition
      name={name}
      share="report-label"
      enter="none"
      exit="none"
      update="none"
    >
      <bdi className="report-label truncate">{children}</bdi>
    </ViewTransition>
  );
}
