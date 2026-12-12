type Capture = {
  id: string;
  screenshotUrl: string | null;
  thumbnailUrl: string | null;
  violationsScreenshotUrl: string | null;
};

export const uploadUrl = /^https:\/\/(?:[a-zA-Z0-9-]+\.ufs\.sh|utfs\.io)\/f\/[\w-]+$/;

// Keep local, authenticated files on their existing endpoint. Use the same
// report URL for navigation preloads and the final image.
export function captureSrc<K extends keyof Omit<Capture, "id">>(
  scan: Pick<Capture, "id" | K> | undefined,
  kind: K,
) {
  const url = scan?.[kind];
  if (!scan || !url || !uploadUrl.test(url)) return url ?? null;
  return `/api/captures/${scan.id}/${kind}`;
}
