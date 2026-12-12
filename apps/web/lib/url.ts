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
    return u.pathname + u.search;
  } catch {
    return name;
  }
}
