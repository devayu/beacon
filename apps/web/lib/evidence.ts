/** The type comes from the bytes, because the browser's answer can be anything. */
export function fileKind(data: Buffer) {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.subarray(0, 4).toString() === "RIFF" && data.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (data.subarray(0, 5).toString() === "%PDF-") return "application/pdf";
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    // eslint-disable-next-line no-control-regex -- finding control characters is the point
    return /[\0-\x08\x0e-\x1f]/.test(text) ? null : "text/plain";
  } catch {
    return null;
  }
}
