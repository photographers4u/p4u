import "dotenv/config";

import { readFileSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

/**
 * READ-ONLY status check for the Instagram import.
 *
 * Compares scripts/data/instagram-profiles.json against the live DB and reports,
 * per profile handle:
 *   - done      : matched photographer has avatar AND >= MIN_POSTS uploads
 *   - partial   : matched but missing avatar or too few uploads (needs re-run)
 *   - missing   : no photographer row for this handle at all (needs creation)
 *   - no-data   : JSON row has no avatar and no posts (would be skipped anyway)
 *
 * Makes NO writes. Mirrors the handle-matching logic of import-instagram-profiles.ts.
 *
 * Usage: pnpm tsx scripts/check-import-status.ts
 */

const JSON_PATH = path.join("scripts", "data", "instagram-profiles.json");
const MIN_POSTS = 12; // a "full" import uploads up to 12 posts

function normalizeHandle(input: string): string {
  let v = input.trim().toLowerCase();
  v = v.replace(/^https?:\/\//, "").replace(/^www\./, "");
  v = v.replace(/^instagram\.com\//, "");
  v = v.replace(/^@/, "");
  v = v.split(/[/?#]/)[0] ?? v;
  return v.trim();
}

type ScrapedProfile = {
  username?: string;
  url?: string;
  inputUrl?: string;
  profilePicUrlHD?: string;
  profilePicUrl?: string;
  latestPosts?: { displayUrl?: string }[];
};

function loadProfiles() {
  const raw = readFileSync(JSON_PATH, "utf8").trim();
  const parsed: unknown = JSON.parse(raw);
  const list: unknown[] =
    Array.isArray(parsed) && parsed.length > 0 && Array.isArray(parsed[0])
      ? (parsed[0] as unknown[])
      : (parsed as unknown[]);

  const out: { handle: string; hasAvatar: boolean; postCount: number }[] = [];
  const seen = new Set<string>();
  for (const entry of list) {
    const p = entry as ScrapedProfile;
    const profileUrl = p.url ?? p.inputUrl;
    const username = p.username ?? (profileUrl ? normalizeHandle(profileUrl) : undefined);
    if (!username) continue;
    const handle = normalizeHandle(username);
    if (!handle || seen.has(handle)) continue;
    seen.add(handle);
    const hasAvatar = !!(p.profilePicUrlHD ?? p.profilePicUrl);
    const postCount = (p.latestPosts ?? []).filter(
      (x) => typeof x.displayUrl === "string" && x.displayUrl.length > 0,
    ).length;
    out.push({ handle, hasAvatar, postCount });
  }
  return out;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is required");

  const profiles = loadProfiles();
  console.log(`Loaded ${profiles.length} unique profile(s) from ${JSON_PATH}\n`);

  const sql = postgres(connectionString, { prepare: false, max: 1 });
  try {
    const rows = await sql<
      { instagram_reel_url: string | null; avatar: string | null; upload_count: number }[]
    >`
      select p.instagram_reel_url, p.avatar,
             (select count(*)::int from app_photographer_upload up where up.photographer_id = p.id) as upload_count
      from app_photographer p
    `;
    const byHandle = new Map<string, { hasAvatar: boolean; uploadCount: number }>();
    for (const r of rows) {
      if (!r.instagram_reel_url) continue;
      const h = normalizeHandle(r.instagram_reel_url);
      if (h && !byHandle.has(h)) byHandle.set(h, { hasAvatar: !!r.avatar, uploadCount: r.upload_count });
    }
    console.log(`DB has ${rows.length} photographer row(s); ${byHandle.size} matchable by handle.\n`);

    const done: string[] = [];
    const partial: string[] = [];
    const missing: string[] = [];
    const noData: string[] = [];

    for (const p of profiles) {
      const m = byHandle.get(p.handle);
      if (!m) {
        if (!p.hasAvatar && p.postCount === 0) noData.push(p.handle);
        else missing.push(p.handle);
        continue;
      }
      const wantPosts = Math.min(p.postCount, MIN_POSTS);
      if (m.hasAvatar && m.uploadCount >= wantPosts && m.uploadCount > 0) done.push(p.handle);
      else partial.push(`${p.handle} (avatar=${m.hasAvatar}, uploads=${m.uploadCount}, json_posts=${p.postCount})`);
    }

    console.log("=== STATUS ===");
    console.log(`  done    (avatar + posts present):  ${done.length}`);
    console.log(`  partial (matched, incomplete):     ${partial.length}`);
    console.log(`  missing (no photographer row):     ${missing.length}`);
    console.log(`  no-data (json empty, skip anyway): ${noData.length}`);
    console.log(`  TOTAL still needing a run:         ${partial.length + missing.length}\n`);

    if (partial.length) {
      console.log("--- PARTIAL (re-run will fill these) ---");
      for (const h of partial) console.log(`  ~ ${h}`);
      console.log();
    }
    if (missing.length) {
      console.log("--- MISSING (re-run will create these) ---");
      for (const h of missing) console.log(`  * ${h}`);
      console.log();
    }
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
