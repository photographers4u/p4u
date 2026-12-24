import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { exiftool } from "exiftool-vendored";
import sharp from "sharp";

/** Camera RAW formats: browsers can't show these, so we use the JPEG inside. */
export const RAW_EXTENSIONS = new Set([
  ".cr2",
  ".cr3",
  ".nef",
  ".nrw",
  ".arw",
  ".srf",
  ".sr2",
  ".raf",
  ".dng",
  ".orf",
  ".rw2",
  ".pef",
  ".srw",
  ".3fr",
  ".iiq",
]);

export const PREVIEW_LONG_EDGE = 2048;
export const THUMB_LONG_EDGE = 480;

export function isRaw(fileName: string) {
  return RAW_EXTENSIONS.has(extname(fileName).toLowerCase());
}

/**
 * The full-size JPEG a camera embeds in a RAW file. Tries the largest
 * embedded image first; most bodies store a full-resolution JPEG.
 */
async function rawPreview(path: string) {
  const out = `${path}.preview.jpg`;
  for (const extract of [
    () => exiftool.extractJpgFromRaw(path, out),
    () => exiftool.extractPreview(path, out),
    () => exiftool.extractThumbnail(path, out),
  ]) {
    try {
      await extract();
      return await readFile(out);
    } catch {
      // Not every body has every embedded image; try the next one.
    }
  }
  throw new Error("No embedded preview found in this RAW file");
}

/** Diagonal, semi-transparent studio-name watermark sized to the image. */
function watermarkSvg(text: string, width: number, height: number) {
  const size = Math.round(Math.min(width, height) / 12);
  const safe = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">
      <text x="50%" y="50%" text-anchor="middle" dominant-baseline="middle"
        font-family="DejaVu Sans, Arial, Helvetica, sans-serif" font-weight="700" font-size="${size}"
        fill="white" fill-opacity="0.35" stroke="black" stroke-opacity="0.15"
        transform="rotate(-30 ${width / 2} ${height / 2})">${safe}</text>
    </svg>`,
  );
}

export type ProcessedImage = {
  preview: Buffer;
  thumb: Buffer;
  /** Size of the original as shown (after EXIF rotation). */
  width: number;
  height: number;
};

/**
 * Makes the web preview (2048px, optionally watermarked) and grid thumbnail
 * (480px) for an original photo on disk.
 */
export async function processImage(
  path: string,
  fileName: string,
  { watermark }: { watermark: string | null },
): Promise<ProcessedImage> {
  const source = isRaw(fileName)
    ? await rawPreview(path)
    : await readFile(path);
  // PNGs may be transparent; JPEG has no alpha, so put them on white.
  const base = sharp(source, { failOn: "none" })
    .rotate()
    .flatten({ background: "#ffffff" });
  const meta = await base.clone().metadata();
  const rotated = (meta.orientation ?? 1) >= 5;
  const width = (rotated ? meta.height : meta.width) ?? 0;
  const height = (rotated ? meta.width : meta.height) ?? 0;

  const fit = (edge: number) =>
    base.clone().resize({
      width: edge,
      height: edge,
      fit: "inside",
      withoutEnlargement: true,
    });

  let preview = await fit(PREVIEW_LONG_EDGE)
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();
  if (watermark) {
    const { width: w = 0, height: h = 0 } = await sharp(preview).metadata();
    preview = await sharp(preview)
      .composite([{ input: watermarkSvg(watermark, w, h) }])
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  }
  const thumb = await fit(THUMB_LONG_EDGE)
    .jpeg({ quality: 75, mozjpeg: true })
    .toBuffer();

  return { preview, thumb, width, height };
}
