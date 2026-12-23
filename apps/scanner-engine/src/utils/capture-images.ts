import sharp from "sharp";

// Match the card's 16:10 crop and top alignment, including on short pages.
export function createThumbnail(png: Buffer) {
  return sharp(png)
    .resize(480, 300, { fit: "cover", position: "north" })
    .webp({ quality: 80 })
    .toBuffer();
}

/** Small enough to follow along with. The scan keeps the full capture. */
export function createFrame(jpeg: Buffer) {
  return sharp(jpeg)
    .resize(1280, 1280, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 70, effort: 2 })
    .toBuffer();
}

export async function compressCapture(png: Buffer) {
  // Bound the encoder's working set and avoid WebP's 16383px side limit.
  const image = sharp(png);
  const { width, height } = await image.metadata();
  if (width > 16383 || height > 16383 || width * height > 24_000_000)
    return png;
  const webp = await image.webp({ lossless: true, effort: 2 }).toBuffer();
  return webp.length < png.length ? webp : png;
}
