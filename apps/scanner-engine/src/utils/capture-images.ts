import sharp from "sharp";

// Match the card's 16:10 crop and top alignment, including on short pages.
export function createThumbnail(png: Buffer) {
  return sharp(png)
    .resize(480, 300, { fit: "cover", position: "north" })
    .webp({ quality: 80 })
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
