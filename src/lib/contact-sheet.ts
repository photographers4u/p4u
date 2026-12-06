/**
 * Contact Sheet: the Pro photo selection engine. Client-safe constants and
 * helpers shared by the Studio UI, the client page (/s/[slug]) and the API.
 */

export const sheetStatusValues = [
  /** The client can heart photos. */
  "selecting",
  /** The client sent their picks; hearts are locked. */
  "submitted",
  /** Edits are on the same link (Finals tab). */
  "delivered",
  /** Closed by the studio: the link shows a closed message. */
  "closed",
] as const;
export type SheetStatus = (typeof sheetStatusValues)[number];

export const sheetStatusLabels: Record<SheetStatus, string> = {
  selecting: "Client selecting",
  submitted: "Selection received",
  delivered: "Finals delivered",
  closed: "Closed",
};

export const sheetPhotoStatusValues = [
  "uploading",
  "processing",
  "ready",
  "failed",
] as const;
export type SheetPhotoStatus = (typeof sheetPhotoStatusValues)[number];

/** Same list as the media worker's RAW_EXTENSIONS. */
export const RAW_EXTENSIONS = [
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
] as const;
export const IMAGE_EXTENSIONS = [
  ".jpg",
  ".jpeg",
  ".png",
  ".heic",
  ".heif",
  ".webp",
  ".tif",
  ".tiff",
] as const;

/** One file can be up to 200 MB (big medium-format RAWs). */
export const MAX_SHEET_FILE_BYTES = 200 * 1024 * 1024;
/** Files per "request upload links" call; the browser batches above this. */
export const SHEET_UPLOAD_BATCH = 50;

export const SHEET_SLUG_PATTERN = /^[a-z0-9]{10}$/;

export function fileExtension(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot).toLowerCase() : "";
}

export function isRawFile(name: string) {
  return (RAW_EXTENSIONS as readonly string[]).includes(fileExtension(name));
}

export function isImageFile(name: string) {
  return (IMAGE_EXTENSIONS as readonly string[]).includes(fileExtension(name));
}

/**
 * Filename without folder or extension, lower-cased: how an edit finds its
 * original (IMG_1234.CR3 <-> IMG_1234.jpg, "IMG_1234-Edit.jpg" too).
 */
export function fileStem(name: string) {
  const base = name.split(/[\\/]/).pop() ?? name;
  const dot = base.lastIndexOf(".");
  return (dot > 0 ? base.slice(0, dot) : base).trim().toLowerCase();
}

/** Stems an edit may carry for its original (Lightroom/Photoshop suffixes). */
export function editStemCandidates(name: string) {
  const stem = fileStem(name);
  const stripped = stem
    .replace(/[-_ ](edit|edited|final|retouched?|hdr|pano)(-?\d+)?$/i, "")
    .replace(/[-_ ]\d{1,2}$/, "")
    .replace(/ copy( \d+)?$/i, "");
  return [...new Set([stem, stripped])];
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

export function sheetPath(slug: string) {
  return `/s/${slug}`;
}

/** One cookie per sheet, so unlocking one link doesn't unlock others. */
export function sheetAccessCookieName(slug: string) {
  return `p4u_sheet_${slug}`;
}

/** Comma-separated stems for Lightroom's Library Filter ("Filename"). */
export function lightroomFilter(filenames: string[]) {
  return filenames.map((name) => fileStem(name)).join(", ");
}
