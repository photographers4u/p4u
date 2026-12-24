import "server-only";

import { type Bucket, Storage } from "@google-cloud/storage";
import { env } from "@/lib/env";

/**
 * Google Cloud Storage access. Two buckets:
 * - public: avatars, portfolio, covers, quote documents (served via CDN)
 * - private: Contact Sheet originals and edits (signed URLs only)
 *
 * Credentials come from a base64 service-account key because the app runs on
 * Hostinger, outside GCP.
 */
export class StorageNotConfiguredError extends Error {
  constructor(what: string) {
    super(`Cloud storage isn't configured (${what} missing).`);
    this.name = "StorageNotConfiguredError";
  }
}

let storage: Storage | null = null;

function client() {
  if (storage) return storage;
  if (!env.GCP_SA_KEY_B64)
    throw new StorageNotConfiguredError("GCP_SA_KEY_B64");

  const credentials = JSON.parse(
    Buffer.from(env.GCP_SA_KEY_B64, "base64").toString("utf8"),
  ) as { client_email: string; private_key: string; project_id?: string };

  storage = new Storage({
    projectId: env.GCP_PROJECT_ID ?? credentials.project_id,
    credentials: {
      client_email: credentials.client_email,
      private_key: credentials.private_key,
    },
  });
  return storage;
}

export type BucketKind = "public" | "private";

export function bucket(kind: BucketKind): Bucket {
  const name =
    kind === "public" ? env.GCS_PUBLIC_BUCKET : env.GCS_PRIVATE_BUCKET;
  if (!name) {
    throw new StorageNotConfiguredError(
      kind === "public" ? "GCS_PUBLIC_BUCKET" : "GCS_PRIVATE_BUCKET",
    );
  }
  return client().bucket(name);
}

export function isGcsConfigured() {
  return Boolean(
    env.GCP_SA_KEY_B64 &&
      env.GCS_PUBLIC_BUCKET &&
      env.NEXT_PUBLIC_MEDIA_BASE_URL,
  );
}

/** Public files never change in place (new uploads get new names). */
const IMMUTABLE_CACHE = "public, max-age=31536000, immutable";

export async function putObject(
  kind: BucketKind,
  key: string,
  body: Buffer,
  contentType: string,
) {
  await bucket(kind)
    .file(key)
    .save(body, {
      resumable: false,
      contentType,
      metadata: {
        cacheControl: kind === "public" ? IMMUTABLE_CACHE : "private, no-store",
      },
    });
}

/** Deletes objects; already-missing ones are fine. */
export async function deleteObjects(kind: BucketKind, keys: string[]) {
  await Promise.all(
    keys.map((key) => bucket(kind).file(key).delete({ ignoreNotFound: true })),
  );
}

/**
 * A resumable upload session the browser can PUT a large file into
 * directly, so big files (RAW photos) never pass through our server.
 * The returned URL is single-use and valid for about a week.
 */
export async function createResumableUpload(
  kind: BucketKind,
  key: string,
  {
    contentType,
    origin,
    customMetadata,
  }: {
    contentType: string;
    origin: string;
    /** x-goog-meta-* values, e.g. the media worker's `watermark`. */
    customMetadata?: Record<string, string>;
  },
) {
  const [url] = await bucket(kind)
    .file(key)
    .createResumableUpload({
      origin,
      metadata: {
        contentType,
        cacheControl: kind === "public" ? IMMUTABLE_CACHE : "private, no-store",
        ...(customMetadata ? { metadata: customMetadata } : {}),
      },
    });
  return url;
}

/** Deletes every object under a folder, e.g. `sheets/<id>/`. */
export async function deletePrefix(kind: BucketKind, prefix: string) {
  if (!prefix.endsWith("/") || prefix.length < 4) {
    throw new Error(`Refusing to delete prefix "${prefix}"`);
  }
  await bucket(kind).deleteFiles({ prefix, force: true });
}

/**
 * POSTs JSON to the Cloud Run media worker, authenticated with a Google ID
 * token for the app's service account (the worker only allows run.invoker).
 */
export async function callMediaWorker<T>(path: string, body: unknown) {
  if (!env.MEDIA_WORKER_URL) {
    throw new StorageNotConfiguredError("MEDIA_WORKER_URL");
  }
  const auth = client().authClient;
  const idClient = await auth.getIdTokenClient(env.MEDIA_WORKER_URL);
  const response = await idClient.request<T>({
    url: `${env.MEDIA_WORKER_URL}${path}`,
    method: "POST",
    data: body,
    // The worker's own limit (--timeout=3600): big zips take minutes.
    timeout: 3_600_000,
  });
  return response.data;
}

/** Size and type of an uploaded object, or null if it doesn't exist. */
export async function statObject(kind: BucketKind, key: string) {
  const [exists] = await bucket(kind).file(key).exists();
  if (!exists) return null;
  const [metadata] = await bucket(kind).file(key).getMetadata();
  return {
    size: Number(metadata.size ?? 0),
    contentType: metadata.contentType ?? "application/octet-stream",
  };
}

/** Short-lived download link for a private object. */
export async function signedReadUrl(
  key: string,
  {
    expiresInSeconds = 15 * 60,
    expiresAt,
    downloadName,
  }: {
    expiresInSeconds?: number;
    /** Fixed expiry, so repeat page loads get the same (cacheable) URL. */
    expiresAt?: Date;
    downloadName?: string;
  } = {},
) {
  const [url] = await bucket("private")
    .file(key)
    .getSignedUrl({
      version: "v4",
      action: "read",
      expires: expiresAt ?? Date.now() + expiresInSeconds * 1000,
      ...(downloadName
        ? {
            responseDisposition: `attachment; filename="${downloadName.replace(/"/g, "")}"`,
          }
        : {}),
    });
  return url;
}
