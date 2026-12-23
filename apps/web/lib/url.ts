export function host(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

/** Label for a page shown under its host: custom names stay, generated ones become the path. */
export function pagePath(name: string, url: string) {
  try {
    const u = new URL(url);
    const generated = u.pathname === "/" ? u.host : u.host + u.pathname;
    if (name !== generated && name !== url) return name;
    return u.pathname === "/" && !u.search && !u.hash
      ? "Home"
      : u.pathname + u.search + u.hash;
  } catch {
    return name;
  }
}

/** Project identity is the URL host, including a non-default port. */
export function groupByProject<T extends { url: string; projectHost?: string }>(
  pages: T[],
) {
  const projects = new Map<string, T[]>();
  for (const page of pages) {
    const site = page.projectHost ?? host(page.url);
    const group = projects.get(site);
    if (group) group.push(page);
    else projects.set(site, [page]);
  }
  return [...projects.entries()];
}

export function projectIconProps(pages: { url: string; favicon?: string }[]) {
  const page = pages.find((candidate) => candidate.favicon) ?? pages[0]!;
  return { url: page.url, favicon: page.favicon };
}

/** A website's list of monitored pages, opened at one of them. */
export function projectUrl(websiteId: string | undefined, pageId?: string) {
  if (!websiteId) return "/websites";
  return `/websites/${websiteId}/routes` + (pageId ? "?page=" + pageId : "");
}

export type PageBranch<T> = {
  segment: string;
  path: string;
  children: Map<string, PageBranch<T>>;
  pages: { page: T; label: string }[];
};

/** A path prefix can contain pages without being a registered page itself. */
export function pageTree<T extends { url: string }>(pages: T[]) {
  const roots = new Map<string, PageBranch<T>>();
  for (const page of pages) {
    const { pathname, search, hash } = new URL(page.url);
    const trailing = pathname !== "/" && pathname.endsWith("/") ? "/" : "";
    const segments = pathname.slice(1, trailing ? -1 : undefined).split("/");
    let siblings = roots;
    let path = "";
    for (const [index, part] of segments.entries()) {
      const segment = "/" + part;
      path += segment;
      let node = siblings.get(segment);
      if (!node) {
        node = {
          segment,
          path,
          children: new Map(),
          pages: [],
        };
        siblings.set(segment, node);
      }
      if (index === segments.length - 1) {
        node.pages.push({ page, label: segment + trailing + search + hash });
      }
      siblings = node.children;
    }
  }
  return roots;
}

// The path stays together even when filtering or paging separates siblings.
export function cardTitle(page: {
  url: string;
  name: string;
  customName?: string;
}) {
  const title = pagePath(page.name, page.url);
  const { pathname } = new URL(page.url);
  const split = pathname.replace(/\/$/, "").lastIndexOf("/");
  if (page.customName || split <= 0) return { prefix: "", label: title };
  return { prefix: title.slice(0, split), label: title.slice(split) };
}
