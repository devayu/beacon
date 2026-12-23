/** Uploaded files are shown as data. Nothing in them may run on our origin. */
export function fileResponse(file: { name: string; type: string; data: Uint8Array }) {
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.type === "text/plain" ? "text/plain; charset=utf-8" : file.type,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
