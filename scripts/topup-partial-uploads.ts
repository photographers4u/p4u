import "dotenv/config";

import path from "node:path";
import { readFileSync } from "node:fs";
import { client, collections, withTransaction } from "../src/server/db";
import { newId } from "../src/server/db/helpers/base-column";
import { getPhotographerUploadCounts } from "./lib/photographer-upload-counts";

/**
 * Top up photographers that were partially imported — they have an avatar and
 * 1..11 uploads, but the JSON has more posts. The main import script skips them
 * (its guard skips anything already populated), so this fills them to MAX_POSTS.
 *
 * For each target handle:
 *   - read existing upload count N (and existing image_urls, to skip dupes)
 *   - re-host the JSON posts that aren't already present, appending at
 *     display_order = N, N+1, ... up to MAX_POSTS total.
 *   - set avatar only if currently null.
 *
 * Re-hosts to ImageKit, same as the main import.
 *
 * Usage:
 *   pnpm tsx scripts/topup-partial-uploads.ts --dry-run
 *   pnpm tsx scripts/topup-partial-uploads.ts
 *   pnpm tsx scripts/topup-partial-uploads.ts --only=star.wedstudio
 */

const JSON_PATH = path.join("scripts", "data", "instagram-profiles.json");
const IMAGEKIT_UPLOAD_ENDPOINT =
  "https://upload.imagekit.io/api/v1/files/upload";
const PORTFOLIO_FOLDER = "/photographers4u/photographers/portfolio";
const AVATAR_FOLDER = "/photographers4u/photographers/avatar";
const MAX_POSTS = 12;
const DOWNLOAD_TIMEOUT_MS = 20_000;
const UPLOAD_TIMEOUT_MS = 30_000;

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const onlyArg = args.find((a) => a.startsWith("--only="));

function normalizeHandle(input: string): string {
  let v = input.trim().toLowerCase();
  v = v.replace(/^https?:\/\//, "").replace(/^www\./, "");
  v = v.replace(/^instagram\.com\//, "");
  v = v.replace(/^@/, "");
  v = v.split(/[/?#]/)[0] ?? v;
  return v.trim();
}

const ONLY_HANDLE = onlyArg
  ? normalizeHandle(onlyArg.slice("--only=".length))
  : null;

type ScrapedProfile = {
  username?: string;
  url?: string;
  inputUrl?: string;
  profilePicUrlHD?: string;
  profilePicUrl?: string;
  latestPosts?: { displayUrl?: string }[];
};

function loadProfilesByHandle() {
  const raw = readFileSync(JSON_PATH, "utf8").trim();
  const parsed: unknown = JSON.parse(raw);
  const list: unknown[] =
    Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])
      ? (parsed[0] as unknown[])
      : (parsed as unknown[]);

  const byHandle = new Map<
    string,
    { avatarUrl: string | null; postUrls: string[] }
  >();
  for (const entry of list) {
    const p = entry as ScrapedProfile;
    const profileUrl = p.url ?? p.inputUrl;
    const username =
      p.username ?? (profileUrl ? normalizeHandle(profileUrl) : undefined);
    if (!username) continue;
    const handle = normalizeHandle(username);
    if (!handle || byHandle.has(handle)) continue;
    const avatarUrl = p.profilePicUrlHD ?? p.profilePicUrl ?? null;
    const postUrls = (p.latestPosts ?? [])
      .map((x) => x.displayUrl)
      .filter((u): u is string => typeof u === "string" && u.length > 0)
      .slice(0, MAX_POSTS);
    byHandle.set(handle, { avatarUrl, postUrls });
  }
  return byHandle;
}

function imagekitAuthHeader(): string {
  const key = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!key || key.includes("replace-with")) {
    throw new Error("IMAGEKIT_PRIVATE_KEY is not configured in .env");
  }
  return `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  attempts = 2,
): Promise<Response> {
  let lastErr: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

async function rehostToImageKit(
  sourceUrl: string,
  handle: string,
  kind: "avatar" | "portfolio",
) {
  const res = await fetchWithTimeout(
    sourceUrl,
    { cache: "no-store" },
    DOWNLOAD_TIMEOUT_MS,
  );
  if (!res.ok) throw new Error(`download failed (${res.status})`);
  const contentType = res.headers.get("content-type") ?? "image/jpeg";
  const ext = contentType.includes("png")
    ? "png"
    : contentType.includes("webp")
      ? "webp"
      : "jpg";
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length === 0) throw new Error("downloaded image is empty");

  const prefix =
    kind === "avatar" ? "photographer-avatar" : "photographer-portfolio";
  const folder = kind === "avatar" ? AVATAR_FOLDER : PORTFOLIO_FOLDER;

  const form = new FormData();
  form.set(
    "file",
    new Blob([buffer], { type: contentType }),
    `ig-${handle}-${Date.now()}.${ext}`,
  );
  form.set("fileName", `${prefix}-${handle}-${Date.now()}.${ext}`);
  form.set("folder", folder);
  form.set("tags", `photographers4u,instagram-import,topup,${kind},${handle}`);
  form.set("useUniqueFileName", "true");

  const upload = await fetchWithTimeout(
    IMAGEKIT_UPLOAD_ENDPOINT,
    {
      method: "POST",
      headers: { Authorization: imagekitAuthHeader() },
      body: form,
      cache: "no-store",
    },
    UPLOAD_TIMEOUT_MS,
  );
  const payload = (await upload.json().catch(() => null)) as {
    url?: string;
    fileId?: string;
    message?: string;
  } | null;
  if (!upload.ok || !payload?.url || !payload?.fileId) {
    throw new Error(
      `ImageKit upload failed: ${payload?.message ?? upload.status}`,
    );
  }
  return { url: payload.url, fileId: payload.fileId };
}

async function main() {
  if (!DRY_RUN) imagekitAuthHeader();

  const json = loadProfilesByHandle();

  const summary = {
    toppedUp: 0,
    postsAdded: 0,
    avatarsSet: 0,
    skipped: 0,
    failed: [] as string[],
  };

  try {
    // Find candidates: avatar OR uploads present, but uploads < MAX_POSTS.
    const rows = (await getPhotographerUploadCounts()).filter(
      (row) => row.avatar !== null || row.uploadCount > 0,
    );

    for (const row of rows) {
      if (!row.instagramReelUrl) continue;
      const handle = normalizeHandle(row.instagramReelUrl);
      if (ONLY_HANDLE && handle !== ONLY_HANDLE) continue;

      const src = json.get(handle);
      if (!src) continue; // no JSON data for this handle
      const wantTotal = Math.min(src.postUrls.length, MAX_POSTS);
      if (row.uploadCount >= wantTotal && row.avatar) {
        summary.skipped++;
        continue;
      }

      try {
        // Existing image_urls don't map back to instagram source URLs (re-hosted),
        // so we can't dedupe by URL. Instead we append the LAST (wantTotal - existing)
        // JSON posts, i.e. the ones beyond what was already imported.
        const existing = row.uploadCount;
        const needed = wantTotal - existing;
        const toAdd = needed > 0 ? src.postUrls.slice(existing, wantTotal) : [];

        if (DRY_RUN) {
          console.log(
            `  ~ ${handle}: has ${existing} uploads${row.avatar ? "" : ", no avatar"} — WOULD add ${toAdd.length} post(s)${row.avatar ? "" : " + avatar"}`,
          );
          summary.toppedUp++;
          summary.postsAdded += toAdd.length;
          if (!row.avatar && src.avatarUrl) summary.avatarsSet++;
          continue;
        }

        // Set avatar if missing.
        let setAvatar: { url: string } | null = null;
        if (!row.avatar && src.avatarUrl) {
          setAvatar = await rehostToImageKit(
            src.avatarUrl,
            handle,
            "avatar",
          ).catch((e) => {
            console.error(
              `    ~ ${handle}: avatar rehost failed (${e instanceof Error ? e.message : e})`,
            );
            return null;
          });
        }

        const newRows: { url: string; fileId: string }[] = [];
        for (const postUrl of toAdd) {
          try {
            newRows.push(await rehostToImageKit(postUrl, handle, "portfolio"));
          } catch (err) {
            console.error(
              `    ~ ${handle}: skipped one post (${err instanceof Error ? err.message : err})`,
            );
          }
        }

        if (!setAvatar && newRows.length === 0) {
          summary.skipped++;
          console.log(`  = ${handle}: nothing new to add`);
          continue;
        }

        await withTransaction(async (tx) => {
          const now = new Date();
          if (setAvatar) {
            await collections.photographer.updateOne(
              { _id: row.id },
              { $set: { avatar: setAvatar.url, updatedAt: now } },
              { session: tx },
            );
          }
          for (let i = 0; i < newRows.length; i++) {
            const r = newRows[i];
            const order = existing + i;
            await collections.photographerUpload.insertOne(
              {
                _id: newId(),
                createdAt: now,
                updatedAt: now,
                photographerId: row.id,
                imageUrl: r.url,
                storageFileId: r.fileId,
                displayOrder: order,
                pinnedAt: existing === 0 && i === 0 ? now : null,
              },
              { session: tx },
            );
          }
        });

        summary.toppedUp++;
        summary.postsAdded += newRows.length;
        if (setAvatar) summary.avatarsSet++;
        console.log(
          `  + ${handle}: +${newRows.length} post(s)${setAvatar ? " + avatar" : ""} (now ${existing + newRows.length})`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        summary.failed.push(`${handle}: ${msg}`);
        console.error(`  ✗ ${handle}: FAILED — ${msg}`);
      }
    }
  } finally {
    await client.close();
  }

  console.log("\n=== Top-up Summary ===");
  console.log(`  Photographers topped up: ${summary.toppedUp}`);
  console.log(`  Posts added:             ${summary.postsAdded}`);
  console.log(`  Avatars set:             ${summary.avatarsSet}`);
  console.log(`  Skipped (already full):  ${summary.skipped}`);
  console.log(`  Failed:                  ${summary.failed.length}`);
  for (const f of summary.failed) console.log(`    - ${f}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
