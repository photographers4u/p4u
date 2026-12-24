import { env } from "@/lib/env";

/**
 * Public media URLs on our GCS bucket, and their resized copies.
 *
 * GCS can't resize on the fly the way ImageKit's `?tr=` did, so uploads of
 * avatars, portfolio photos and covers also store one 640px JPEG next to the
 * original, named `<original-without-extension>.w640.jpg`. Link previews
 * (WhatsApp skips images over ~600 KB) and thumbnails use that copy.
 */
export const MEDIA_VARIANT_SUFFIX = ".w640.jpg";
export const MEDIA_VARIANT_WIDTH = 640;

function mediaBase() {
  return env.NEXT_PUBLIC_MEDIA_BASE_URL?.replace(/\/$/, "") ?? null;
}

/** Object key -> public URL. */
export function publicMediaUrl(key: string) {
  const base = mediaBase();
  if (!base) throw new Error("NEXT_PUBLIC_MEDIA_BASE_URL is not set.");
  return `${base}/${key.split("/").map(encodeURIComponent).join("/")}`;
}

/** Key of the 640px copy for an original's key. */
export function variantKey(key: string) {
  const dot = key.lastIndexOf(".");
  const slash = key.lastIndexOf("/");
  const stem = dot > slash ? key.slice(0, dot) : key;
  return `${stem}${MEDIA_VARIANT_SUFFIX}`;
}

/** True for URLs served from our public bucket / CDN. */
export function isOwnMediaUrl(url: string) {
  const base = mediaBase();
  return Boolean(base && url.startsWith(`${base}/`));
}

/** The 640px copy of one of our image URLs; other URLs come back unchanged. */
export function mediaVariantUrl(url: string) {
  if (!isOwnMediaUrl(url) || url.endsWith(MEDIA_VARIANT_SUFFIX)) return url;
  const query = url.indexOf("?");
  const path = query >= 0 ? url.slice(0, query) : url;
  return variantKey(path);
}
