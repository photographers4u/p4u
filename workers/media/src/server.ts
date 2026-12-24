import { createHmac } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Storage } from "@google-cloud/storage";
import archiver from "archiver";
import { exiftool } from "exiftool-vendored";
import { processImage } from "./process-image.js";

/**
 * P4U media worker (Cloud Run, private: only Eventarc and the app's service
 * account may invoke it).
 *
 * POST /events  Eventarc "object finalized" on the private bucket. For
 *               sheets/<sheetId>/originals/<name> it writes
 *               sheets/<sheetId>/previews/<name>.jpg and .../thumbs/<name>.jpg
 *               (watermarked if the object's metadata says so). Edits in
 *               .../edits/<name> get edit-previews/ and edit-thumbs/ (never
 *               watermarked). Then it reports back to the app (HMAC-signed).
 * POST /zip     { entries: [{ key, name }], destKey } -> streams the files
 *               into one zip in the private bucket (stored, not recompressed:
 *               photos are already compressed).
 *
 * Env: APP_CALLBACK_URL, MEDIA_WORKER_SECRET, PORT (set by Cloud Run).
 */

const storage = new Storage();
const PORT = Number(process.env.PORT ?? 8080);
const CALLBACK_URL = process.env.APP_CALLBACK_URL;
const SECRET = process.env.MEDIA_WORKER_SECRET;
const SHEET_KEY = /^sheets\/([^/]+)\/(originals|edits)\/(.+)$/;

async function readJson<T>(req: IncomingMessage): Promise<T> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString("utf8")) as T;
}

/** Tells the app a photo is ready (or failed). Retries a few times. */
async function callback(payload: Record<string, unknown>) {
  if (!CALLBACK_URL || !SECRET) {
    console.warn(
      "APP_CALLBACK_URL / MEDIA_WORKER_SECRET not set; skipping callback",
    );
    return;
  }
  const body = JSON.stringify(payload);
  const signature = createHmac("sha256", SECRET).update(body).digest("hex");
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const response = await fetch(CALLBACK_URL, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-media-signature": signature,
        },
        body,
      });
      if (response.ok) return;
      console.error(
        "callback rejected",
        response.status,
        await response.text(),
      );
    } catch (error) {
      console.error("callback failed", error);
    }
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
  }
  // Throwing makes Eventarc retry the whole event later.
  throw new Error("App callback failed");
}

type DerivedFolder = "previews" | "thumbs" | "edit-previews" | "edit-thumbs";

function derivedKey(sheetId: string, folder: DerivedFolder, name: string) {
  return `sheets/${sheetId}/${folder}/${name}.jpg`;
}

async function handleFinalized(bucketName: string, key: string) {
  const match = SHEET_KEY.exec(key);
  if (!match) return { skipped: true };
  const [, sheetId, folder, name] = match;
  const isEdit = folder === "edits";

  const bucket = storage.bucket(bucketName);
  const file = bucket.file(key);
  const [metadata] = await file.getMetadata();
  // Edits are the finished photos: never watermarked.
  const watermark = isEdit
    ? null
    : (metadata.metadata?.watermark as string | undefined)?.trim() || null;

  const dir = await mkdtemp(join(tmpdir(), "media-"));
  const local = join(dir, basename(name));
  try {
    await file.download({ destination: local });
    const result = await processImage(local, name, { watermark });
    const previewKey = derivedKey(
      sheetId,
      isEdit ? "edit-previews" : "previews",
      name,
    );
    const thumbKey = derivedKey(
      sheetId,
      isEdit ? "edit-thumbs" : "thumbs",
      name,
    );
    const save = {
      resumable: false,
      contentType: "image/jpeg",
      metadata: { cacheControl: "private, max-age=86400" },
    };
    await Promise.all([
      bucket.file(previewKey).save(result.preview, save),
      bucket.file(thumbKey).save(result.thumb, save),
    ]);
    await callback({
      key,
      status: "ready",
      previewKey,
      thumbKey,
      width: result.width,
      height: result.height,
      size: Number(metadata.size ?? 0),
    });
    return { processed: true };
  } catch (error) {
    console.error("processing failed", key, error);
    // A file we can't read won't get better on retry: report and move on.
    await callback({
      key,
      status: "failed",
      error: String(error).slice(0, 300),
    });
    return { processed: false };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

type ZipRequest = {
  bucket?: string;
  entries: { key: string; name: string }[];
  destKey: string;
};

async function handleZip({ bucket: bucketName, entries, destKey }: ZipRequest) {
  const name = bucketName ?? process.env.GCS_PRIVATE_BUCKET;
  if (!name) throw new Error("No bucket");
  if (
    !destKey.startsWith("sheets/") ||
    entries.some((e) => !e.key.startsWith("sheets/"))
  ) {
    throw new Error("Only Contact Sheet files can be zipped");
  }
  const bucket = storage.bucket(name);
  const archive = archiver("zip", { store: true });
  const upload = bucket.file(destKey).createWriteStream({
    resumable: true,
    contentType: "application/zip",
    metadata: { cacheControl: "private, no-store" },
  });

  const used = new Set<string>();
  const done = pipeline(archive, upload);
  for (const entry of entries) {
    // Two files with one name would overwrite each other when unzipped.
    let fileName = entry.name;
    for (let n = 2; used.has(fileName.toLowerCase()); n++) {
      fileName = entry.name.replace(/(\.[^.]*)?$/, (ext) => ` (${n})${ext}`);
    }
    used.add(fileName.toLowerCase());
    archive.append(bucket.file(entry.key).createReadStream(), {
      name: fileName,
    });
  }
  await archive.finalize();
  await done;
  return { destKey, files: entries.length, bytes: archive.pointer() };
}

const server = createServer(async (req, res) => {
  const send = (status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };
  try {
    if (req.method === "GET" && req.url === "/health")
      return send(200, { ok: true });

    if (req.method === "POST" && req.url === "/events") {
      // Eventarc binary mode: the GCS object resource is the body.
      const object = await readJson<{ bucket: string; name: string }>(req);
      return send(200, await handleFinalized(object.bucket, object.name));
    }

    if (req.method === "POST" && req.url === "/zip") {
      return send(200, await handleZip(await readJson<ZipRequest>(req)));
    }

    send(404, { message: "Not found" });
  } catch (error) {
    console.error(error);
    send(500, { message: String(error) });
  }
});

server.listen(PORT, () => console.log(`media worker on :${PORT}`));
process.on("SIGTERM", () => {
  server.close();
  void exiftool.end();
});
