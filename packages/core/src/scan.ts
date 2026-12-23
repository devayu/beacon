export const viewports = {
  desktop: { name: "Desktop", width: 1920, height: 1080 },
  tablet: { name: "Tablet", width: 820, height: 1180 },
  mobile: { name: "Mobile", width: 390, height: 844 },
} as const;
export type Viewport = keyof typeof viewports;
export const isViewport = (value: unknown): value is Viewport =>
  typeof value === "string" && Object.hasOwn(viewports, value);

/** Only scans with the same variant can be compared. */
export function scanVariant(scan: {
  viewport: string;
  environmentId?: string | null;
  profileId?: string | null;
  standard: string;
}) {
  return [scan.viewport, scan.environmentId ?? "", scan.profileId ?? "", scan.standard].join("|");
}

/** Matches a path against patterns such as /account/* or /products/:id. */
export function matchesPath(path: string, pattern: string) {
  const source = pattern
    .trim()
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*+/g, ".*")
    .replace(/:[a-z_]\w*/gi, "[^/]+");
  return new RegExp(`^${source}/?$`, "i").test(path);
}

/** Exact host, or any subdomain when written as *.example.com. */
export function hostAllowed(host: string, approved: readonly string[]) {
  const name = host.toLowerCase();
  return approved.some((entry) => {
    const rule = entry.trim().toLowerCase();
    return rule.startsWith("*.") ? name.endsWith(rule.slice(1)) : name === rule;
  });
}
