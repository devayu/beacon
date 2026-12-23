import { SaxesParser } from "saxes";
import { requestSite } from "./check-page";

const maxDocuments = 32;
const maxPages = 10000;
const maxBytes = 8 * 1024 * 1024;

export function parseSitemap(xml: string) {
  const parser = new SaxesParser({ xmlns: true });
  const locations: string[] = [];
  const stack: string[] = [];
  let index = false;
  let value = "";
  let reading = false;
  let namespace = "";
  parser.on("doctype", () => {
    throw new Error("Unexpected doctype");
  });
  parser.on("opentag", ({ local, uri }) => {
    if (!stack.length) {
      if (local !== "sitemapindex" && local !== "urlset")
        throw new Error("Not a sitemap");
      index = local === "sitemapindex";
      namespace = uri;
    }
    if (stack.length > 64) throw new Error("Too deeply nested");
    stack.push(uri === namespace ? local : "");
    // Exclude image:loc, video metadata and alternate language links.
    if (
      stack.length === 3 &&
      stack[1] === (index ? "sitemap" : "url") &&
      stack[2] === "loc"
    ) {
      value = "";
      reading = true;
    }
  });
  function text(chunk: string) {
    if (reading && value.length <= 4096) value += chunk;
  }
  parser.on("text", text);
  parser.on("cdata", text);
  parser.on("closetag", () => {
    if (stack.length === 3 && reading) {
      reading = false;
      if (value.trim() && value.length <= 4096) locations.push(value.trim());
    }
    stack.pop();
  });
  parser.write(xml).close();
  return { index, locations };
}

function siteUrl(value: string, site: URL) {
  const url = URL.parse(value, site.origin);
  if (
    !url ||
    url.origin !== site.origin ||
    url.username ||
    url.password ||
    url.protocol !== site.protocol ||
    url.href.length > 4096 ||
    /[\\\r\n\t]/.test(value)
  )
    return null;
  url.hash = "";
  return url.href;
}

const files = /\.(?:pdf|zip|png|jpe?g|gif|svg|webp|avif|ico|css|js|mjs|json|xml|txt|mp[34]|webm|woff2?|docx?|xlsx?|pptx?|csv|dmg|exe)$/i;
const crawlDocuments = 30;
const crawlPages = 500;

/** Links on one page that lead to other pages of the same site. */
export function linksIn(html: string, base: URL) {
  const links = new Set<string>();
  for (const [, , double, single, bare] of html.matchAll(
    /<a\s[^>]*?\bhref\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
  )) {
    const value = (double ?? single ?? bare ?? "").replaceAll("&amp;", "&").trim();
    const url = value && URL.parse(value, base);
    if (!url || url.origin !== base.origin || url.username || files.test(url.pathname)) continue;
    // Signing out or removing something is not a page.
    if (/\/(log-?out|sign-?out|delete|remove)\b/i.test(url.pathname)) continue;
    links.add(url.pathname);
  }
  return links;
}

/** Breadth first, a few at a time, and never for long. */
async function crawl(seed: string, input: URL, site: URL, signal: AbortSignal) {
  const pages = new Set<string>();
  const visited = new Set<string>();
  const queue = [new URL(seed).pathname];
  while (queue.length && visited.size < crawlDocuments && pages.size < crawlPages && !signal.aborted) {
    const batch = queue.splice(0, Math.min(5, crawlDocuments - visited.size));
    batch.forEach((path) => visited.add(path));
    const found = await Promise.all(
      batch.map(async (path) => {
        const document = await requestSite(
          new URL(path, site),
          AbortSignal.any([signal, AbortSignal.timeout(4000)]),
          2 * 1024 * 1024,
        );
        if ("error" in document || document.url.origin !== site.origin) return new Set<string>();
        pages.add(input.origin + document.url.pathname);
        return linksIn(document.body, document.url);
      }),
    );
    for (const path of found.flatMap((links) => [...links])) {
      if (pages.size >= crawlPages) break;
      pages.add(input.origin + path);
      if (!visited.has(path) && !queue.includes(path)) queue.push(path);
    }
  }
  return { pages, partial: queue.length > 0 || signal.aborted };
}

export async function findPages(input: URL, saved: string[]) {
  const direct = /\.xml(?:\.gz)?$/i.test(input.pathname);
  const checked = await requestSite(input);
  if ("error" in checked) return checked;
  // Fetch documents from the verified www/HTTPS destination. Page URLs keep
  // the submitted origin so a redirect never splits an existing project.
  const site =
    checked.url.host.replace(/^www\./, "") === input.host.replace(/^www\./, "")
      ? checked.url
      : input;
  const seed = direct ? null : input.href;
  const pages = new Map<string, string | null>();
  if (seed) pages.set(seed, null);
  const signal = AbortSignal.timeout(10000);
  const queue: string[] = [];
  const seen = new Set<string>();
  const roots = new Set<string>();
  let partial = false;
  let bytes = 0;
  function enqueue(value: string) {
    const url = siteUrl(value, site);
    if (!url || seen.has(url)) return;
    if (seen.size >= maxDocuments) {
      partial = true;
      return;
    }
    seen.add(url);
    queue.push(url);
  }
  if (direct) enqueue(checked.url.href);
  else {
    saved.forEach(enqueue);
    const robots = await requestSite(
      new URL("/robots.txt", site),
      AbortSignal.timeout(2500),
      512 * 1024,
    );
    if (!("error" in robots)) {
      for (const match of robots.body.matchAll(/^\s*sitemap:\s*([^\s#]+)/gim))
        enqueue(match[1]!);
    }
  }
  const advertised = new Set(queue);
  const defaults = ["/sitemap.xml", "/sitemap_index.xml", "/sitemap-index.xml"];
  const children = new Set<string>();
  while (!signal.aborted && bytes < 2 * maxBytes) {
    if (!queue.length && !direct && !roots.size && defaults.length) {
      enqueue(defaults.shift()!);
      if (!queue.length) continue;
    }
    const url = queue.shift();
    if (!url) break;
    const document = await requestSite(
      new URL(url),
      AbortSignal.any([signal, AbortSignal.timeout(3500)]),
      maxBytes,
    );
    try {
      if ("error" in document) throw new Error("Unavailable sitemap");
      bytes += Buffer.byteLength(document.body);
      const { index, locations } = parseSitemap(document.body);
      if (!children.has(url)) roots.add(document.url.href);
      for (const loc of locations) {
        const source = siteUrl(loc, site) ?? siteUrl(loc, input);
        if (!source) continue;
        const {pathname, search} = new URL(source);
        const href = (index ? site.origin : input.origin) + pathname + search;
        if (index) {
          if (!seen.has(href)) children.add(href);
          enqueue(href);
        } else {
          if (pages.size >= maxPages && !pages.has(href)) {
            partial = true;
            break;
          }
          if (!pages.get(href)) pages.set(href, document.url.href);
        }
      }
      if (pages.size >= maxPages) break;
    } catch {
      if (children.has(url) || advertised.has(url)) partial = true;
    }
  }
  // No sitemap to read, so follow the links people see.
  if (!roots.size && seed) {
    const crawled = await crawl(seed, input, site, AbortSignal.timeout(12000));
    for (const url of crawled.pages) if (!pages.has(url)) pages.set(url, null);
    partial ||= crawled.partial;
  }
  if (!pages.size)
    return {
      error:
        "No pages found in this sitemap. Enter a page URL or another sitemap.",
    };
  return {
    host: input.host,
    seed,
    sitemapUrls: [...roots],
    partial: partial || queue.length > 0 || (roots.size > 0 && signal.aborted),
    pages: Array.from(pages, ([url, sitemapUrl]) => ({ url, sitemapUrl })),
  };
}
