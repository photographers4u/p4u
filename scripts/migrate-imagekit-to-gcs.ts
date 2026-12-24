import "dotenv/config";

import { Storage } from "@google-cloud/storage";
import type { Document } from "mongodb";
import sharp from "sharp";
import {
  MEDIA_VARIANT_WIDTH,
  publicMediaUrl,
  variantKey,
} from "../src/lib/media-url";
import db, { client } from "../src/server/db";
import { COLLECTIONS } from "../src/server/db/schema";

/**
 * Copies every ImageKit file the database points at into the public GCS
 * bucket and rewrites the URLs (and their file ids) to the GCS copies.
 *
 * Safe to re-run: only values still on ik.imagekit.io are touched, each
 * update only applies if the field still holds the old URL, and files that
 * are already in the bucket aren't uploaded again.
 *
 * Usage:
 *   pnpm media:migrate              # dry run: counts only, writes nothing
 *   pnpm media:migrate --apply      # copy files and rewrite the database
 *   pnpm media:migrate --apply --limit 20   # try a small batch first
 */

const APPLY = process.argv.includes("--apply");
const limitArg = process.argv.indexOf("--limit");
const LIMIT =
  limitArg > 0 ? Number.parseInt(process.argv[limitArg + 1] ?? "", 10) : null;
const CONCURRENCY = 8;

/** Collections that can hold image URLs. Analytics/auth tables are skipped. */
const SCANNED = [
  COLLECTIONS.user,
  COLLECTIONS.photographer,
  COLLECTIONS.photographerUpload,
  COLLECTIONS.studio,
  COLLECTIONS.studioProject,
  COLLECTIONS.studioDelivery,
  COLLECTIONS.studioMember,
  COLLECTIONS.notification,
];

const IMAGEKIT_URL = /^https:\/\/ik\.imagekit\.io\/[^/]+\/(.+)$/;
/** Sibling fields that hold the provider file id for a URL field. */
const FILE_ID_FIELDS = ["storageFileId", "fileId"];
/** Paths that are shown as photos and get the 640px preview copy. */
const PHOTO_PATH = /\/(avatar|portfolio|cover)\//;

type Hit = {
  collection: string;
  _id: unknown;
  /** Dotted path of the URL field, e.g. "landingPage.coverUrl". */
  path: string;
  url: string;
  /** Dotted path of a sibling file-id field to rewrite, if any. */
  fileIdPath: string | null;
};

function findImageKitUrls(
  value: unknown,
  path: string,
  parent: Record<string, unknown> | null,
  out: Omit<Hit, "collection" | "_id">[],
) {
  if (typeof value === "string") {
    if (IMAGEKIT_URL.test(value) && parent) {
      const prefix = path.includes(".")
        ? path.slice(0, path.lastIndexOf(".") + 1)
        : "";
      const fileIdField = FILE_ID_FIELDS.find(
        (field) => typeof parent[field] === "string",
      );
      out.push({
        path,
        url: value,
        fileIdPath: fileIdField ? `${prefix}${fileIdField}` : null,
      });
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => {
      findImageKitUrls(item, `${path}.${index}`, parent, out);
    });
    return;
  }
  if (value && typeof value === "object" && !(value instanceof Date)) {
    const record = value as Record<string, unknown>;
    for (const [key, child] of Object.entries(record)) {
      if (key === "_id") continue;
      findImageKitUrls(child, path ? `${path}.${key}` : key, record, out);
    }
  }
}

function storageClient() {
  const keyB64 = process.env.GCP_SA_KEY_B64;
  if (!keyB64) throw new Error("GCP_SA_KEY_B64 is required.");
  const credentials = JSON.parse(
    Buffer.from(keyB64, "base64").toString("utf8"),
  );
  return new Storage({
    projectId: process.env.GCP_PROJECT_ID ?? credentials.project_id,
    credentials: {
      client_email: credentials.client_email,
      private_key: credentials.private_key,
    },
  });
}

/** ImageKit URL -> object key, keeping ImageKit's folder layout. */
function keyFor(url: string) {
  const match = IMAGEKIT_URL.exec(url.split("?")[0]);
  if (!match) throw new Error(`Not an ImageKit URL: ${url}`);
  return decodeURIComponent(match[1]);
}

async function copyFile(storage: Storage, url: string) {
  const bucketName = process.env.GCS_PUBLIC_BUCKET;
  if (!bucketName) throw new Error("GCS_PUBLIC_BUCKET is required.");
  const bucket = storage.bucket(bucketName);
  const key = keyFor(url);
  const file = bucket.file(key);
  const withVariant = PHOTO_PATH.test(`/${key}`);

  const [exists] = await file.exists();
  let body: Buffer | null = null;
  if (!exists) {
    // The original, untransformed file (no ?tr=).
    const response = await fetch(url.split("?")[0]);
    if (!response.ok) throw new Error(`Download failed (${response.status})`);
    body = Buffer.from(await response.arrayBuffer());
    await file.save(body, {
      resumable: false,
      contentType:
        response.headers.get("content-type") ?? "application/octet-stream",
      metadata: { cacheControl: "public, max-age=31536000, immutable" },
    });
  }

  if (withVariant) {
    const variant = bucket.file(variantKey(key));
    const [variantExists] = await variant.exists();
    if (!variantExists) {
      body ??= (await file.download())[0];
      const preview = await sharp(body, { failOn: "none" })
        .rotate()
        .resize({ width: MEDIA_VARIANT_WIDTH, withoutEnlargement: true })
        .jpeg({ quality: 78, mozjpeg: true })
        .toBuffer();
      await variant.save(preview, {
        resumable: false,
        contentType: "image/jpeg",
        metadata: { cacheControl: "public, max-age=31536000, immutable" },
      });
    }
  }

  return { key, url: publicMediaUrl(key) };
}

async function main() {
  const hits: Hit[] = [];
  for (const name of SCANNED) {
    const cursor = db.collection<Document>(name).find({});
    for await (const doc of cursor) {
      const found: Omit<Hit, "collection" | "_id">[] = [];
      findImageKitUrls(doc, "", null, found);
      for (const hit of found)
        hits.push({ ...hit, collection: name, _id: doc._id });
    }
  }

  const urls = [...new Set(hits.map((hit) => hit.url.split("?")[0]))];
  const byCollection = hits.reduce<Record<string, number>>((acc, hit) => {
    acc[hit.collection] = (acc[hit.collection] ?? 0) + 1;
    return acc;
  }, {});
  console.log(
    `Found ${hits.length} ImageKit references (${urls.length} files).`,
  );
  console.table(byCollection);

  if (!APPLY) {
    console.log(
      "\nDry run. Re-run with --apply to copy files and rewrite URLs.",
    );
    return;
  }
  if (!process.env.NEXT_PUBLIC_MEDIA_BASE_URL) {
    throw new Error("NEXT_PUBLIC_MEDIA_BASE_URL is required.");
  }

  const storage = storageClient();
  const todo = LIMIT ? urls.slice(0, LIMIT) : urls;
  const copied = new Map<string, { key: string; url: string }>();
  const failed: { url: string; error: string }[] = [];

  let next = 0;
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      while (next < todo.length) {
        const url = todo[next++];
        try {
          copied.set(url, await copyFile(storage, url));
          if (copied.size % 50 === 0) {
            console.log(`  copied ${copied.size}/${todo.length}`);
          }
        } catch (error) {
          failed.push({ url, error: String(error) });
        }
      }
    }),
  );

  let updated = 0;
  for (const hit of hits) {
    const target = copied.get(hit.url.split("?")[0]);
    if (!target) continue;
    const set: Record<string, string> = { [hit.path]: target.url };
    if (hit.fileIdPath) set[hit.fileIdPath] = `gcs:${target.key}`;
    const result = await db
      .collection<Document>(hit.collection)
      .updateOne({ _id: hit._id, [hit.path]: hit.url } as Document, {
        $set: set,
      });
    updated += result.modifiedCount;
  }

  console.log(`\nCopied ${copied.size} files, updated ${updated} fields.`);
  if (failed.length > 0) {
    console.log(`${failed.length} files failed (re-run to retry):`);
    for (const row of failed.slice(0, 20))
      console.log(`  ${row.url}: ${row.error}`);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => client.close());
