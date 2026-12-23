/** Only ever an address on this site, so a crafted link can't send people elsewhere. */
export function nextPath(value: string | string[] | undefined) {
  if (typeof value !== "string" || !/^\/(?![/\\])/.test(value) || /[\s\\]/.test(value)) return undefined;
  return value;
}
