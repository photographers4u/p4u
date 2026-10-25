import "dotenv/config";

import { randomBytes } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { hashPassword } from "better-auth/crypto";
import {
  client,
  collections,
  type DBSession,
  withTransaction,
} from "../src/server/db";
import { newId } from "../src/server/db/helpers/base-column";
import { photographerSlugFromName } from "../src/zod/helpers/safe-nanoid";
import { getPhotographerUploadCounts } from "./lib/photographer-upload-counts";

/**
 * Import scraped Instagram profiles into the live photographers DB.
 *
 * Input: scripts/data/instagram-profiles.json — Apify Instagram-profile-scraper export.
 * Supports both [ [ {...} ] ] (wrapped) and [ {...} ] (flat). Each profile has
 * { username, url, fullName, profilePicUrlHD, latestPosts:[{ displayUrl }] }.
 *
 * Mapping (per profile, keyed by normalized Instagram handle = username):
 *   - profilePicUrlHD            -> app_photographer.avatar          (the round avatar)
 *   - latestPosts[].displayUrl   -> app_photographer_upload docs     (the "Work" gallery;
 *                                   first one is the listing card cover)
 *   All images are re-hosted to ImageKit (raw Instagram CDN URLs carry an `oe=` expiry).
 *
 *   - MATCH against app_photographer.instagramReelUrl:
 *       - if the photographer has 0 uploads AND no avatar -> set avatar + insert post uploads.
 *       - else -> skip (already populated).
 *   - NO MATCH -> create user (better-auth credential account, hashed password) +
 *       app_photographer (avatar set, isPublished=true, status='pending_verification') +
 *       post uploads, and append email/password to scripts/data/created-credentials.csv.
 *
 * Writes the collections directly (raw inserts, no DAL defaults).
 *
 * Usage:
 *   pnpm tsx scripts/import-instagram-profiles.ts --dry-run
 *   pnpm tsx scripts/import-instagram-profiles.ts --only=<handle>
 *   pnpm tsx scripts/import-instagram-profiles.ts --limit=5
 *   pnpm tsx scripts/import-instagram-profiles.ts
 */

const JSON_PATH = path.join("scripts", "data", "instagram-profiles.json");
const CSV_PATH = path.join("scripts", "data", "created-credentials.csv");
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
const ONLY_HANDLE = onlyArg
  ? normalizeHandle(onlyArg.slice("--only=".length))
  : null;
const limitArg = args.find((a) => a.startsWith("--limit="));
const LIMIT = limitArg
  ? Number.parseInt(limitArg.slice("--limit=".length), 10)
  : null;

type ScrapedPost = { displayUrl?: string };
type ScrapedProfile = {
  username?: string;
  url?: string;
  inputUrl?: string;
  fullName?: string;
  profilePicUrlHD?: string;
  profilePicUrl?: string;
  latestPosts?: ScrapedPost[];
};

type Profile = {
  profileUrl: string;
  handle: string;
  avatarUrl: string | null;
  postUrls: string[];
  name: string | null;
};

/** Lowercase Instagram handle: no protocol/www/leading-@/trailing slash/query. */
function normalizeHandle(input: string): string {
  let v = input.trim().toLowerCase();
  v = v.replace(/^https?:\/\//, "").replace(/^www\./, "");
  v = v.replace(/^instagram\.com\//, "");
  v = v.replace(/^@/, "");
  v = v.split(/[/?#]/)[0] ?? v;
  return v.trim();
}

function generatePassword(): string {
  return randomBytes(16).toString("base64url").slice(0, 18);
}

function loadProfiles(): Profile[] {
  const raw = readFileSync(JSON_PATH, "utf8").trim();
  if (!raw || raw === "[]") {
    throw new Error(`No data in ${JSON_PATH} — paste the JSON array first.`);
  }
  const parsed: unknown = JSON.parse(raw);
  let list: unknown[];
  if (Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])) {
    list = parsed[0] as unknown[];
  } else if (Array.isArray(parsed)) {
    list = parsed;
  } else {
    throw new Error(`${JSON_PATH} must be a JSON array.`);
  }

  const out: Profile[] = [];
  const seen = new Set<string>();
  list.forEach((entry, i) => {
    const p = entry as ScrapedProfile;
    const profileUrl = p.url ?? p.inputUrl;
    const username =
      p.username ?? (profileUrl ? normalizeHandle(profileUrl) : undefined);
    if (!username) {
      console.warn(`  ! row ${i}: no username/url — skipped`);
      return;
    }
    const handle = normalizeHandle(username);
    const avatarUrl = p.profilePicUrlHD ?? p.profilePicUrl ?? null;
    const postUrls = (p.latestPosts ?? [])
      .map((post) => post.displayUrl)
      .filter((u): u is string => typeof u === "string" && u.length > 0)
      .slice(0, MAX_POSTS);
    if (!avatarUrl && postUrls.length === 0) {
      console.warn(`  ! ${handle}: no avatar and no posts — skipped`);
      return;
    }
    if (seen.has(handle)) {
      console.warn(
        `  ! duplicate handle in JSON, skipping later one: ${handle}`,
      );
      return;
    }
    seen.add(handle);
    out.push({
      profileUrl: profileUrl ?? `https://www.instagram.com/${handle}`,
      handle,
      avatarUrl,
      postUrls,
      name: p.fullName?.trim() || null,
    });
  });
  return out;
}

function imagekitAuthHeader(): string {
  const key = process.env.IMAGEKIT_PRIVATE_KEY;
  if (!key || key.includes("replace-with")) {
    throw new Error("IMAGEKIT_PRIVATE_KEY is not configured in .env");
  }
  return `Basic ${Buffer.from(`${key}:`).toString("base64")}`;
}

/** Fetch with a hard timeout + one retry, so a slow/dead URL can't stall the run. */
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

/** Download a (possibly expiring) image URL and re-upload it to ImageKit. */
async function rehostToImageKit(
  sourceUrl: string,
  handle: string,
  kind: "avatar" | "portfolio",
): Promise<{ url: string; fileId: string }> {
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
  form.set("tags", `photographers4u,instagram-import,${kind},${handle}`);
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

/** Re-host all post images; returns rows ready for insert. First post = display_order 0, pinned. */
async function rehostPosts(p: Profile) {
  const rows: { url: string; fileId: string }[] = [];
  for (const postUrl of p.postUrls) {
    try {
      rows.push(await rehostToImageKit(postUrl, p.handle, "portfolio"));
    } catch (err) {
      console.error(
        `    ~ ${p.handle}: skipped one post (${err instanceof Error ? err.message : err})`,
      );
    }
  }
  return rows;
}

/** Inserts re-hosted posts in order; the first one is pinned (the listing cover). */
async function insertPostUploads(
  photographerId: string,
  postRows: { url: string; fileId: string }[],
  now: Date,
  tx: DBSession,
) {
  for (let i = 0; i < postRows.length; i++) {
    const row = postRows[i];
    await collections.photographerUpload.insertOne(
      {
        _id: newId(),
        createdAt: now,
        updatedAt: now,
        photographerId,
        imageUrl: row.url,
        storageFileId: row.fileId,
        displayOrder: i,
        pinnedAt: i === 0 ? now : null,
      },
      { session: tx },
    );
  }
}

async function main() {
  if (!DRY_RUN) imagekitAuthHeader();

  let profiles = loadProfiles();
  if (ONLY_HANDLE) {
    profiles = profiles.filter((p) => p.handle === ONLY_HANDLE);
    console.log(`--only=${ONLY_HANDLE}: ${profiles.length} matching row(s)`);
  }
  if (LIMIT != null) profiles = profiles.slice(0, LIMIT);
  console.log(`Loaded ${profiles.length} profile(s) from ${JSON_PATH}`);
  if (DRY_RUN) console.log("DRY RUN — no ImageKit upload, no DB writes.\n");

  const summary = {
    populated: 0,
    skippedAlready: 0,
    created: 0,
    postsUploaded: 0,
    failed: [] as string[],
  };
  const createdCreds: Array<{
    email: string;
    password: string;
    slug: string;
    instagram: string;
  }> = [];

  try {
    const photographers = await getPhotographerUploadCounts();
    const byHandle = new Map<
      string,
      { id: string; uploadCount: number; hasAvatar: boolean }
    >();
    for (const row of photographers) {
      if (!row.instagramReelUrl) continue;
      const h = normalizeHandle(row.instagramReelUrl);
      if (h && !byHandle.has(h)) {
        byHandle.set(h, {
          id: row.id,
          uploadCount: row.uploadCount,
          hasAvatar: !!row.avatar,
        });
      }
    }
    console.log(`Indexed ${byHandle.size} existing photographers by handle.\n`);

    let processed = 0;
    for (const p of profiles) {
      processed++;
      if (processed % 25 === 0) {
        console.log(
          `  --- progress ${processed}/${profiles.length} (populated=${summary.populated}, created=${summary.created}, skipped=${summary.skippedAlready}, posts=${summary.postsUploaded}, failed=${summary.failed.length}) ---`,
        );
      }
      try {
        const match = byHandle.get(p.handle);

        if (match && (match.uploadCount > 0 || match.hasAvatar)) {
          summary.skippedAlready++;
          console.log(
            `  = ${p.handle}: already populated (uploads=${match.uploadCount}, avatar=${match.hasAvatar}) — skipped`,
          );
          continue;
        }

        if (DRY_RUN) {
          if (match)
            console.log(
              `  + ${p.handle}: matched, empty — WOULD set avatar + ${p.postUrls.length} post(s)`,
            );
          else
            console.log(
              `  * ${p.handle}: no match — WOULD create user + photographer + avatar + ${p.postUrls.length} post(s)`,
            );
          if (match) summary.populated++;
          else summary.created++;
          summary.postsUploaded += p.postUrls.length;
          continue;
        }

        // Re-host avatar + all posts to ImageKit.
        const avatar = p.avatarUrl
          ? await rehostToImageKit(p.avatarUrl, p.handle, "avatar").catch(
              (e) => {
                console.error(
                  `    ~ ${p.handle}: avatar rehost failed (${e instanceof Error ? e.message : e})`,
                );
                return null;
              },
            )
          : null;
        const postRows = await rehostPosts(p);

        if (match) {
          await withTransaction(async (tx) => {
            const now = new Date();
            if (avatar) {
              await collections.photographer.updateOne(
                { _id: match.id },
                { $set: { avatar: avatar.url, updatedAt: now } },
                { session: tx },
              );
            }
            await insertPostUploads(match.id, postRows, now, tx);
          });
          summary.populated++;
          summary.postsUploaded += postRows.length;
          console.log(
            `  + ${p.handle}: avatar${avatar ? "✓" : "✗"} + ${postRows.length} post(s)`,
          );
          continue;
        }

        // No match -> create user + photographer + avatar + posts.
        const email = `work.photographers4u+${p.handle}@gmail.com`;
        const password = generatePassword();
        const name = p.name ?? p.handle;
        const slug = photographerSlugFromName(name);
        const passwordHash = await hashPassword(password);

        await withTransaction(async (tx) => {
          const now = new Date();
          const userId = newId();
          await collections.user.insertOne(
            {
              _id: userId,
              name,
              email,
              emailVerified: true,
              image: null,
              role: null,
              banned: false,
              banReason: null,
              banExpires: null,
              createdAt: now,
              updatedAt: now,
            },
            { session: tx },
          );
          await collections.account.insertOne(
            {
              _id: newId(),
              accountId: userId,
              providerId: "credential",
              userId,
              accessToken: null,
              refreshToken: null,
              idToken: null,
              accessTokenExpiresAt: null,
              refreshTokenExpiresAt: null,
              scope: null,
              password: passwordHash,
              createdAt: now,
              updatedAt: now,
            },
            { session: tx },
          );
          const photographerId = newId();
          await collections.photographer.insertOne(
            {
              _id: photographerId,
              createdAt: now,
              updatedAt: now,
              userId,
              name,
              slug,
              avatar: avatar?.url ?? null,
              bio: null,
              instagramReelUrl: p.profileUrl,
              youtubeVideoUrl: null,
              locationCity: null,
              locationCountry: "india",
              experienceYears: null,
              onboardingStep: 1,
              isPublished: true,
              isFeatured: false,
              status: "pending_verification",
              rejectionReason: null,
              reviewedBy: null,
              reviewedAt: null,
            },
            { session: tx },
          );
          await insertPostUploads(photographerId, postRows, now, tx);
        });

        createdCreds.push({ email, password, slug, instagram: p.profileUrl });
        summary.created++;
        summary.postsUploaded += postRows.length;
        console.log(
          `  * ${p.handle}: created (${slug}) avatar${avatar ? "✓" : "✗"} + ${postRows.length} post(s)`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        summary.failed.push(`${p.handle}: ${msg}`);
        console.error(`  ✗ ${p.handle}: FAILED — ${msg}`);
      }
    }
  } finally {
    await client.close();
  }

  if (!DRY_RUN && createdCreds.length > 0) {
    const header = "email,password,slug,instagram\n";
    const rows = createdCreds
      .map((c) => `${c.email},${c.password},${c.slug},${c.instagram}`)
      .join("\n");
    try {
      const existing = readFileSync(CSV_PATH, "utf8");
      appendFileSync(
        CSV_PATH,
        (existing.endsWith("\n") ? "" : "\n") + rows + "\n",
      );
    } catch {
      writeFileSync(CSV_PATH, header + rows + "\n");
    }
    console.log(
      `\nWrote ${createdCreds.length} credential row(s) to ${CSV_PATH}`,
    );
  }

  console.log("\n=== Summary ===");
  console.log(`  Populated (matched, was empty):    ${summary.populated}`);
  console.log(`  Skipped (already populated):       ${summary.skippedAlready}`);
  console.log(`  Created (new photographer+creds):  ${summary.created}`);
  console.log(`  Post images uploaded:              ${summary.postsUploaded}`);
  console.log(`  Failed:                            ${summary.failed.length}`);
  for (const f of summary.failed) console.log(`    - ${f}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
