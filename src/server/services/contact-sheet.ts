import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import type { AnyBulkWriteOperation } from "mongodb";
import { customAlphabet } from "nanoid";
import {
  editStemCandidates,
  fileStem,
  isImageFile,
  isRawFile,
  type SheetStatus,
  sheetPath,
} from "@/lib/contact-sheet";
import { env } from "@/lib/env";
import { collections } from "@/server/db";
import { newId, timestampFields } from "@/server/db/helpers/base-column";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { isDuplicateKeyError } from "@/server/db/helpers/mongo";
import type {
  SheetZipJob,
  StudioSheetDoc,
  StudioSheetPhotoDoc,
} from "@/server/db/schema";
import {
  clearAttempts,
  reserveAttempt,
  wrongAttemptError,
} from "@/server/lib/attempt-lock";
import { getEntitlements, requireEntitlement } from "@/server/services/billing";
import { requireStudio } from "@/server/services/studio";
import {
  notifyClient,
  notifyStudioOwner,
} from "@/server/services/studio-notify";
import {
  callMediaWorker,
  createResumableUpload,
  deleteObjects,
  deletePrefix,
  signedReadUrl,
  statObject,
} from "@/server/storage/gcs";
import type {
  SheetCreateInput,
  SheetUpdateInput,
  SheetUploadInput,
} from "@/zod/schema/contact-sheet";

/**
 * Contact Sheet, the Pro photo selection engine.
 *
 * Files never pass through this server: the browser PUTs each one straight
 * into the private bucket through a resumable session, the Cloud Run media
 * worker makes a 2048px preview and a 480px thumb (watermarked if the sheet
 * says so) and calls back /api/internal/media/processed. The client hearts
 * photos on /s/[slug]; each heart is saved at once, so a reload loses
 * nothing. Submitting locks the hearts and tells the studio. Edits uploaded
 * later are matched to their originals by filename and shown on the same
 * link as Finals.
 */

/** Storage calls, swappable in tests (no bucket there). */
export const sheetStorage = {
  createResumableUpload,
  statObject,
  signedReadUrl,
  deleteObjects,
  deletePrefix,
  callMediaWorker,
};

const PIN_LOCK_FIELDS = {
  failures: "pinFailures",
  lockedUntil: "pinLockedUntil",
};
export const SHEET_ACCESS_MAX_AGE = 60 * 60 * 24 * 30;
/** The bucket deletes zips after 3 days (lifecycle rule). */
const ZIP_LIFETIME_MS = 3 * 24 * 60 * 60 * 1000;
/** A zip still "building" after this is treated as lost (server restart). */
const ZIP_STALE_MS = 65 * 60 * 1000;
const GB = 1024 ** 3;

const newSlug = customAlphabet("23456789abcdefghijkmnpqrstuvwxyz", 10);

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function safeFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "photo";
  return base.replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120) || "photo";
}

function originalKey(sheetId: string, photoId: string, name: string) {
  return `sheets/${sheetId}/originals/${photoId}-${safeFileName(name)}`;
}

function editKey(sheetId: string, photoId: string, name: string) {
  return `sheets/${sheetId}/edits/${photoId}-${safeFileName(name)}`;
}

/**
 * Signed URLs expire on the next 2-hour boundary plus 2 hours, so reloads
 * within a window get identical URLs and the browser cache keeps working.
 */
function batchExpiry(now = Date.now()) {
  const window = 2 * 60 * 60 * 1000;
  return new Date(Math.ceil(now / window) * window + window);
}

async function signKeys(keys: (string | null | undefined)[]) {
  const expiresAt = batchExpiry();
  const unique = [...new Set(keys.filter((k): k is string => Boolean(k)))];
  const urls = await Promise.all(
    unique.map((key) => sheetStorage.signedReadUrl(key, { expiresAt })),
  );
  return new Map(unique.map((key, i) => [key, urls[i]]));
}

function zipIsLive(job: SheetZipJob | null | undefined, now = Date.now()) {
  if (!job) return null;
  if (job.status === "building" && now - job.startedAt.getTime() > ZIP_STALE_MS)
    return null;
  if (
    job.status === "ready" &&
    job.finishedAt &&
    now - job.finishedAt.getTime() > ZIP_LIFETIME_MS - 60 * 60 * 1000
  )
    return null;
  return job;
}

function publicZip(job: SheetZipJob | null | undefined) {
  const live = zipIsLive(job);
  return live
    ? {
        status: live.status,
        files: live.files,
        bytes: live.bytes,
        round: live.round,
        startedAt: live.startedAt,
        finishedAt: live.finishedAt,
        error: live.error,
      }
    : null;
}

export type SheetZip = ReturnType<typeof publicZip>;

/** Storage used by all of a studio's sheets (originals + edits). */
export async function getSheetUsage(studioId: string) {
  const [usage, activeSheets] = await Promise.all([
    collections.studioSheetPhoto
      .aggregate<{ bytes: number }>([
        { $match: { studioId } },
        {
          $group: {
            _id: null,
            bytes: {
              $sum: { $add: ["$size", { $ifNull: ["$edit.size", 0] }] },
            },
          },
        },
      ])
      .toArray(),
    collections.studioSheet.countDocuments({
      studioId,
      status: { $ne: "closed" },
    }),
  ]);
  return { storageBytes: usage[0]?.bytes ?? 0, activeSheets };
}

async function loadStudioSheet(studioId: string, sheetId: string) {
  const sheet = await collections.studioSheet.findOne({
    _id: sheetId,
    studioId,
  });
  if (!sheet) throw new NotFoundError("Contact Sheet not found.");
  return sheet;
}

async function touchSheet(sheetId: string, set: Partial<StudioSheetDoc> = {}) {
  await collections.studioSheet.updateOne(
    { _id: sheetId },
    { $set: { ...set, updatedAt: new Date() } },
  );
}

// ---------------------------------------------------------------------------
// Studio: sheets
// ---------------------------------------------------------------------------

export async function listSheets(userId: string) {
  const studio = await requireStudio(userId, "production.manage");
  const [sheets, entitlements, usage] = await Promise.all([
    collections.studioSheet
      .find({ studioId: studio.id })
      .sort({ updatedAt: -1 })
      .limit(500)
      .toArray(),
    getEntitlements(studio.id),
    getSheetUsage(studio.id),
  ]);
  const counts = sheets.length
    ? await collections.studioSheetPhoto
        .aggregate<{
          _id: string;
          photos: number;
          loved: number;
          edits: number;
        }>([
          {
            $match: { sheetId: { $in: sheets.map((s) => s._id) } },
          },
          {
            $group: {
              _id: "$sheetId",
              photos: {
                $sum: { $cond: [{ $eq: ["$kind", "original"] }, 1, 0] },
              },
              loved: { $sum: { $cond: ["$loved", 1, 0] } },
              edits: {
                $sum: { $cond: [{ $ifNull: ["$edit.key", false] }, 1, 0] },
              },
            },
          },
        ])
        .toArray()
    : [];
  const countBySheet = new Map(counts.map((row) => [row._id, row]));

  return {
    studio,
    entitlements,
    usage,
    sheets: sheets.map((sheet) => ({
      id: sheet._id,
      title: sheet.title,
      clientName: sheet.clientName,
      clientPhone: sheet.clientPhone,
      slug: sheet.slug,
      status: sheet.status,
      round: sheet.round,
      selectionLimit: sheet.selectionLimit,
      submittedAt: sheet.submittedAt,
      updatedAt: sheet.updatedAt,
      photos: countBySheet.get(sheet._id)?.photos ?? 0,
      loved: countBySheet.get(sheet._id)?.loved ?? 0,
      edits: countBySheet.get(sheet._id)?.edits ?? 0,
    })),
  };
}

/**
 * Creates the client's sheet, or returns the one they already have: there is
 * one link per client per studio (a returning client gets a new set on it).
 */
export async function createSheet(userId: string, input: SheetCreateInput) {
  const studio = await requireStudio(userId, "production.manage");

  const existing = await collections.studioSheet.findOne(
    { studioId: studio.id, clientPhone: input.clientPhone },
    { projection: { _id: 1 } },
  );
  if (existing) return { id: existing._id, existing: true };

  const entitlements = await requireEntitlement(studio.id, "contactSheet");
  if (entitlements.maxActiveSheets > 0) {
    const { activeSheets } = await getSheetUsage(studio.id);
    if (activeSheets >= entitlements.maxActiveSheets) {
      throw new ForbiddenError(
        `Your plan allows ${entitlements.maxActiveSheets} open Contact Sheets. Close a finished one or upgrade.`,
      );
    }
  }

  if (input.projectId) {
    const project = await collections.studioProject.findOne(
      { _id: input.projectId, studioId: studio.id },
      { projection: { _id: 1 } },
    );
    if (!project) throw new NotFoundError("Project not found.");
  }

  const id = newId();
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await collections.studioSheet.insertOne({
        _id: id,
        studioId: studio.id,
        projectId: input.projectId,
        title: input.title,
        clientName: input.clientName,
        clientPhone: input.clientPhone,
        clientEmail: input.clientEmail,
        slug: newSlug(),
        pin: input.pin,
        pinFailures: 0,
        pinLockedUntil: null,
        watermark: input.watermark,
        selectionLimit: input.selectionLimit,
        message: null,
        status: "selecting",
        round: 1,
        submittedAt: null,
        submitMessage: null,
        deliveredAt: null,
        lastViewedAt: null,
        storageBytes: 0,
        zips: {},
        createdBy: userId,
        ...timestampFields(),
      });
      return { id, existing: false };
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      // Same client created in parallel: hand back theirs.
      const raced = await collections.studioSheet.findOne(
        { studioId: studio.id, clientPhone: input.clientPhone },
        { projection: { _id: 1 } },
      );
      if (raced) return { id: raced._id, existing: true };
      // Otherwise the random slug collided: try another.
    }
  }
  throw new Error("Couldn't create a unique link. Please try again.");
}

type StudioPhoto = {
  id: string;
  kind: "original" | "extra";
  setName: string;
  filename: string;
  isRaw: boolean;
  size: number;
  status: StudioSheetPhotoDoc["status"];
  error: string | null;
  thumbUrl: string | null;
  previewUrl: string | null;
  loved: boolean;
  note: string | null;
  edit: {
    filename: string;
    status: StudioSheetPhotoDoc["status"];
    thumbUrl: string | null;
  } | null;
};

export async function getSheetForStudio(userId: string, sheetId: string) {
  const studio = await requireStudio(userId, "production.manage");
  const sheet = await loadStudioSheet(studio.id, sheetId);
  const [photos, entitlements, usage] = await Promise.all([
    collections.studioSheetPhoto.find({ sheetId }).sort({ order: 1 }).toArray(),
    getEntitlements(studio.id),
    getSheetUsage(studio.id),
  ]);
  const urls = await signKeys(
    photos.flatMap((p) => [p.thumbKey, p.previewKey, p.edit?.thumbKey]),
  );
  const project = sheet.projectId
    ? await collections.studioProject.findOne(
        { _id: sheet.projectId, studioId: studio.id },
        { projection: { name: 1 } },
      )
    : null;

  const rows: StudioPhoto[] = photos.map((p) => ({
    id: p._id,
    kind: p.kind,
    setName: p.setName,
    filename: p.filename,
    isRaw: p.isRaw,
    size: p.size,
    status: p.status,
    error: p.error,
    thumbUrl: p.thumbKey ? (urls.get(p.thumbKey) ?? null) : null,
    previewUrl: p.previewKey ? (urls.get(p.previewKey) ?? null) : null,
    loved: p.loved,
    note: p.note,
    edit: p.edit
      ? {
          filename: p.edit.filename,
          status: p.edit.status,
          thumbUrl: p.edit.thumbKey
            ? (urls.get(p.edit.thumbKey) ?? null)
            : null,
        }
      : null,
  }));

  const selected = photos.filter((p) => p.loved && p.kind === "original");
  return {
    studio,
    entitlements,
    usage,
    projectName: project?.name ?? null,
    sheet: {
      id: sheet._id,
      title: sheet.title,
      clientName: sheet.clientName,
      clientPhone: sheet.clientPhone,
      clientEmail: sheet.clientEmail,
      slug: sheet.slug,
      url: `${env.NEXT_PUBLIC_BASE_URL}${sheetPath(sheet.slug)}`,
      pin: sheet.pin,
      watermark: sheet.watermark,
      selectionLimit: sheet.selectionLimit,
      message: sheet.message,
      status: sheet.status,
      round: sheet.round,
      submittedAt: sheet.submittedAt,
      submitMessage: sheet.submitMessage,
      deliveredAt: sheet.deliveredAt,
      lastViewedAt: sheet.lastViewedAt,
      createdAt: sheet.createdAt,
      zips: {
        selected: publicZip(sheet.zips?.selected),
        finals: publicZip(sheet.zips?.finals),
      },
    },
    photos: rows,
    selectedFilenames: selected.map((p) => p.filename),
  };
}

export async function updateSheet(
  userId: string,
  sheetId: string,
  input: SheetUpdateInput,
) {
  const studio = await requireStudio(userId, "production.manage");
  await loadStudioSheet(studio.id, sheetId);
  const set: Partial<StudioSheetDoc> = {};
  if (input.title !== undefined) set.title = input.title;
  if (input.clientName !== undefined) set.clientName = input.clientName;
  if (input.clientEmail !== undefined) set.clientEmail = input.clientEmail;
  if (input.watermark !== undefined) set.watermark = input.watermark;
  if (input.selectionLimit !== undefined)
    set.selectionLimit = input.selectionLimit;
  if (input.message !== undefined) set.message = input.message;
  if (input.pin !== undefined) {
    set.pin = input.pin;
    set.pinFailures = 0;
    set.pinLockedUntil = null;
  }
  await touchSheet(sheetId, set);
}

/** Lets the client change their picks again (next round). */
export async function reopenSheet(userId: string, sheetId: string) {
  const studio = await requireStudio(userId, "production.manage");
  const sheet = await loadStudioSheet(studio.id, sheetId);
  if (sheet.status === "selecting") return;
  const entitlements = await requireEntitlement(studio.id, "contactSheet");
  if (sheet.status === "closed" && entitlements.maxActiveSheets > 0) {
    const { activeSheets } = await getSheetUsage(studio.id);
    if (activeSheets >= entitlements.maxActiveSheets) {
      throw new ForbiddenError(
        `Your plan allows ${entitlements.maxActiveSheets} open Contact Sheets. Close a finished one or upgrade.`,
      );
    }
  }
  await collections.studioSheet.updateOne(
    { _id: sheetId, status: sheet.status },
    {
      $set: {
        status: "selecting",
        submittedAt: null,
        updatedAt: new Date(),
      },
      ...(sheet.status === "closed" ? {} : { $inc: { round: 1 } }),
    },
  );
}

export async function closeSheet(userId: string, sheetId: string) {
  const studio = await requireStudio(userId, "production.manage");
  await loadStudioSheet(studio.id, sheetId);
  await touchSheet(sheetId, { status: "closed" });
}

/** Shows the edits to the client (Finals tab) and emails them. */
export async function markDelivered(userId: string, sheetId: string) {
  const studio = await requireStudio(userId, "production.manage");
  const sheet = await loadStudioSheet(studio.id, sheetId);
  const edits = await collections.studioSheetPhoto.countDocuments({
    sheetId,
    "edit.status": { $in: ["processing", "ready"] },
  });
  if (edits === 0) {
    throw new BadRequestError("Upload the edited photos first.");
  }
  await touchSheet(sheetId, { status: "delivered", deliveredAt: new Date() });

  const url = `${env.NEXT_PUBLIC_BASE_URL}${sheetPath(sheet.slug)}`;
  await notifyClient(sheet.clientEmail, {
    email: {
      subject: `Your edited photos from ${studio.name} are ready`,
      preview: `${edits} edited photos are ready to download.`,
      heading: "Your photos are ready",
      lines: [
        `Hi ${sheet.clientName}, ${studio.name} has finished editing ${edits} photo${edits === 1 ? "" : "s"} for "${sheet.title}".`,
        "Open the same link you picked your photos on to view and download them.",
      ],
      cta: { label: "View my photos", url },
      footnote: sheet.pin
        ? "You'll need the 4-digit PIN your photographer gave you."
        : null,
    },
  });
}

export async function deleteSheet(userId: string, sheetId: string) {
  const studio = await requireStudio(userId, "production.manage");
  await loadStudioSheet(studio.id, sheetId);
  await sheetStorage.deletePrefix("private", `sheets/${sheetId}/`);
  await collections.studioSheetPhoto.deleteMany({ sheetId });
  await collections.studioSheet.deleteOne({ _id: sheetId });
}

// ---------------------------------------------------------------------------
// Studio: uploads
// ---------------------------------------------------------------------------

export type UploadTicket = {
  name: string;
  photoId: string;
  uploadUrl: string;
  matched?: boolean;
};
export type UploadRejection = { name: string; reason: string };

/**
 * Checks each file against the plan, records it and returns a resumable
 * upload URL per accepted file. Edits are matched to originals by filename;
 * unmatched edits become "Extras".
 */
export async function requestUploads(
  userId: string,
  sheetId: string,
  input: SheetUploadInput,
) {
  const studio = await requireStudio(userId, "production.manage");
  const sheet = await loadStudioSheet(studio.id, sheetId);
  const entitlements = await requireEntitlement(studio.id, "contactSheet");
  if (sheet.status === "closed") {
    throw new BadRequestError("Reopen this Contact Sheet to add photos.");
  }

  const rejected: UploadRejection[] = [];
  const accepted: SheetUploadInput["files"] = [];
  for (const file of input.files) {
    const raw = isRawFile(file.name);
    if (input.kind === "edit" && raw) {
      rejected.push({
        name: file.name,
        reason: "Upload edits as JPEG or PNG, not RAW.",
      });
    } else if (raw && !entitlements.rawUploads) {
      rejected.push({
        name: file.name,
        reason: "RAW files need a plan with RAW uploads.",
      });
    } else if (!raw && !isImageFile(file.name)) {
      rejected.push({ name: file.name, reason: "Not a photo file." });
    } else {
      accepted.push(file);
    }
  }

  if (entitlements.storageGb > 0 && accepted.length) {
    const { storageBytes } = await getSheetUsage(studio.id);
    let room = entitlements.storageGb * GB - storageBytes;
    for (const file of [...accepted]) {
      if (file.size > room) {
        accepted.splice(accepted.indexOf(file), 1);
        rejected.push({
          name: file.name,
          reason: `Your ${entitlements.storageGb} GB storage is full.`,
        });
      } else {
        room -= file.size;
      }
    }
  }

  const tickets: UploadTicket[] = [];
  if (!accepted.length) return { tickets, rejected };

  const origin = env.NEXT_PUBLIC_BASE_URL;
  const now = new Date();

  if (input.kind === "original") {
    const setName = input.setName?.trim() || "Photos";
    const last = await collections.studioSheetPhoto
      .find({ sheetId }, { projection: { order: 1 } })
      .sort({ order: -1 })
      .limit(1)
      .toArray();
    let order = (last[0]?.order ?? 0) + 1;
    const docs: StudioSheetPhotoDoc[] = accepted.map((file) => {
      const id = newId();
      return {
        _id: id,
        sheetId,
        studioId: studio.id,
        kind: "original",
        setName,
        filename: file.name,
        stem: fileStem(file.name),
        order: order++,
        originalKey: originalKey(sheetId, id, file.name),
        isRaw: isRawFile(file.name),
        size: file.size,
        contentType: file.type || null,
        status: "uploading",
        previewKey: null,
        thumbKey: null,
        width: null,
        height: null,
        error: null,
        loved: false,
        lovedAt: null,
        lovedRound: null,
        note: null,
        edit: null,
        ...timestampFields(now),
      };
    });
    const watermark = sheet.watermark ? studio.name : undefined;
    const urls = await Promise.all(
      docs.map((doc) =>
        sheetStorage.createResumableUpload("private", doc.originalKey ?? "", {
          contentType: doc.contentType || "application/octet-stream",
          origin,
          customMetadata: watermark ? { watermark } : undefined,
        }),
      ),
    );
    await collections.studioSheetPhoto.insertMany(docs);
    docs.forEach((doc, i) => {
      tickets.push({
        name: doc.filename,
        photoId: doc._id,
        uploadUrl: urls[i],
      });
    });
  } else {
    // Edits: find each file's original by filename.
    const originals = await collections.studioSheetPhoto
      .find(
        { sheetId, kind: "original" },
        { projection: { stem: 1, loved: 1, edit: 1 } },
      )
      .toArray();
    const byStem = new Map<string, typeof originals>();
    for (const photo of originals) {
      const list = byStem.get(photo.stem) ?? [];
      list.push(photo);
      byStem.set(photo.stem, list);
    }
    const claimed = new Set<string>();
    const ops: AnyBulkWriteOperation<StudioSheetPhotoDoc>[] = [];
    const oldKeys: string[] = [];
    let order = Date.now();

    for (const file of accepted) {
      const candidates = editStemCandidates(file.name).flatMap(
        (stem) => byStem.get(stem) ?? [],
      );
      // Prefer the client's picks when a name repeats across sets.
      const match =
        candidates.find((p) => p.loved && !claimed.has(p._id)) ??
        candidates.find((p) => !claimed.has(p._id));
      const photoId = match?._id ?? newId();
      const key = editKey(sheetId, photoId, file.name);
      const edit = {
        key,
        filename: file.name,
        size: file.size,
        status: "uploading" as const,
        previewKey: null,
        thumbKey: null,
        uploadedAt: now,
      };
      if (match) {
        claimed.add(match._id);
        if (match.edit && match.edit.key !== key) {
          oldKeys.push(
            match.edit.key,
            ...[match.edit.previewKey, match.edit.thumbKey].filter(
              (k): k is string => Boolean(k),
            ),
          );
        }
        ops.push({
          updateOne: {
            filter: { _id: match._id },
            update: { $set: { edit, updatedAt: now } },
          },
        });
      } else {
        ops.push({
          insertOne: {
            document: {
              _id: photoId,
              sheetId,
              studioId: studio.id,
              kind: "extra",
              setName: "Extras",
              filename: file.name,
              stem: fileStem(file.name),
              order: order++,
              originalKey: null,
              isRaw: false,
              size: 0,
              contentType: null,
              status: "ready",
              previewKey: null,
              thumbKey: null,
              width: null,
              height: null,
              error: null,
              loved: false,
              lovedAt: null,
              lovedRound: null,
              note: null,
              edit,
              ...timestampFields(now),
            },
          },
        });
      }
      tickets.push({
        name: file.name,
        photoId,
        uploadUrl: "",
        matched: Boolean(match),
      });
    }
    const urls = await Promise.all(
      tickets.map((ticket, i) =>
        sheetStorage.createResumableUpload(
          "private",
          editKey(sheetId, ticket.photoId, accepted[i].name),
          {
            contentType: accepted[i].type || "application/octet-stream",
            origin,
          },
        ),
      ),
    );
    tickets.forEach((ticket, i) => {
      ticket.uploadUrl = urls[i];
    });
    if (ops.length) await collections.studioSheetPhoto.bulkWrite(ops);
    if (oldKeys.length) {
      await sheetStorage.deleteObjects("private", oldKeys).catch((error) => {
        console.error("[sheet] old edit cleanup failed", error);
      });
    }
  }

  await touchSheet(sheetId);
  return { tickets, rejected };
}

/**
 * The browser finished PUTting these files: check they're in the bucket
 * and wait for the worker. A callback that already arrived wins.
 */
export async function completeUploads(
  userId: string,
  sheetId: string,
  kind: "original" | "edit",
  photoIds: string[],
) {
  const studio = await requireStudio(userId, "production.manage");
  await loadStudioSheet(studio.id, sheetId);
  const photos = await collections.studioSheetPhoto
    .find({ _id: { $in: photoIds }, sheetId })
    .toArray();

  let done = 0;
  let missing = 0;
  for (const photo of photos) {
    const key = kind === "original" ? photo.originalKey : photo.edit?.key;
    if (!key) continue;
    const stat = await sheetStorage.statObject("private", key);
    if (kind === "original") {
      await collections.studioSheetPhoto.updateOne(
        { _id: photo._id, status: "uploading" },
        stat
          ? {
              $set: {
                status: "processing",
                size: stat.size,
                contentType: stat.contentType,
                updatedAt: new Date(),
              },
            }
          : {
              $set: {
                status: "failed",
                error: "Upload didn't finish.",
                updatedAt: new Date(),
              },
            },
      );
    } else {
      await collections.studioSheetPhoto.updateOne(
        { _id: photo._id, "edit.key": key, "edit.status": "uploading" },
        stat
          ? {
              $set: {
                "edit.status": "processing",
                "edit.size": stat.size,
                updatedAt: new Date(),
              },
            }
          : { $set: { "edit.status": "failed", updatedAt: new Date() } },
      );
    }
    if (stat) done++;
    else missing++;
  }
  return { done, missing };
}

export async function deletePhotos(
  userId: string,
  sheetId: string,
  photoIds: string[],
) {
  const studio = await requireStudio(userId, "production.manage");
  await loadStudioSheet(studio.id, sheetId);
  const photos = await collections.studioSheetPhoto
    .find({ _id: { $in: photoIds }, sheetId })
    .toArray();
  const keys = photos.flatMap((p) =>
    [
      p.originalKey,
      p.previewKey,
      p.thumbKey,
      p.edit?.key,
      p.edit?.previewKey,
      p.edit?.thumbKey,
    ].filter((k): k is string => Boolean(k)),
  );
  if (keys.length) await sheetStorage.deleteObjects("private", keys);
  await collections.studioSheetPhoto.deleteMany({
    _id: { $in: photos.map((p) => p._id) },
  });
  await touchSheet(sheetId);
  return { deleted: photos.length };
}

/** Removes just the edit from photos (the original stays). */
export async function deleteEdits(
  userId: string,
  sheetId: string,
  photoIds: string[],
) {
  const studio = await requireStudio(userId, "production.manage");
  await loadStudioSheet(studio.id, sheetId);
  const photos = await collections.studioSheetPhoto
    .find({ _id: { $in: photoIds }, sheetId, edit: { $ne: null } })
    .toArray();
  const keys = photos.flatMap((p) =>
    [p.edit?.key, p.edit?.previewKey, p.edit?.thumbKey].filter(
      (k): k is string => Boolean(k),
    ),
  );
  if (keys.length) await sheetStorage.deleteObjects("private", keys);
  const extras = photos.filter((p) => p.kind === "extra").map((p) => p._id);
  const originals = photos
    .filter((p) => p.kind === "original")
    .map((p) => p._id);
  if (extras.length)
    await collections.studioSheetPhoto.deleteMany({ _id: { $in: extras } });
  if (originals.length)
    await collections.studioSheetPhoto.updateMany(
      { _id: { $in: originals } },
      { $set: { edit: null, updatedAt: new Date() } },
    );
  await touchSheet(sheetId);
  return { deleted: photos.length };
}

/** Short-lived link to one original (RAW or JPEG), for the studio only. */
export async function originalDownloadUrl(
  userId: string,
  sheetId: string,
  photoId: string,
) {
  const studio = await requireStudio(userId, "production.manage");
  await loadStudioSheet(studio.id, sheetId);
  const photo = await collections.studioSheetPhoto.findOne({
    _id: photoId,
    sheetId,
  });
  if (!photo?.originalKey) throw new NotFoundError("Photo not found.");
  return sheetStorage.signedReadUrl(photo.originalKey, {
    downloadName: photo.filename,
  });
}

// ---------------------------------------------------------------------------
// Zips (built by the media worker)
// ---------------------------------------------------------------------------

async function zipEntries(sheetId: string, which: "selected" | "finals") {
  if (which === "selected") {
    const photos = await collections.studioSheetPhoto
      .find({
        sheetId,
        kind: "original",
        loved: true,
        status: { $ne: "uploading" },
        originalKey: { $type: "string" },
      })
      .sort({ order: 1 })
      .toArray();
    return photos.map((p) => ({ key: p.originalKey ?? "", name: p.filename }));
  }
  const photos = await collections.studioSheetPhoto
    .find({ sheetId, "edit.status": { $in: ["processing", "ready"] } })
    .sort({ order: 1 })
    .toArray();
  return photos.map((p) => ({
    key: p.edit?.key ?? "",
    name: p.edit?.filename ?? p.filename,
  }));
}

/**
 * Claims the zip slot (one build at a time per kind), then lets the worker
 * stream the files into one zip in the bucket. The request returns at
 * once; the page polls the sheet for the result.
 *
 * Runs in this Node process. A restart mid-build leaves a stale "building"
 * row that expires after ZIP_STALE_MS. Later: move to Cloud Tasks (retries
 * and survives restarts) if zips get big.
 */
async function startZip(sheet: StudioSheetDoc, which: "selected" | "finals") {
  const entries = await zipEntries(sheet._id, which);
  if (!entries.length) {
    throw new BadRequestError(
      which === "selected"
        ? "The client hasn't picked any photos yet."
        : "There are no edited photos yet.",
    );
  }
  const now = new Date();
  const field = `zips.${which}`;
  const job: SheetZipJob = {
    status: "building",
    key: `sheets/${sheet._id}/zips/${which}-r${sheet.round}-${now.getTime()}.zip`,
    files: entries.length,
    bytes: null,
    round: sheet.round,
    startedAt: now,
    finishedAt: null,
    error: null,
  };
  const claimed = await collections.studioSheet.updateOne(
    {
      _id: sheet._id,
      $or: [
        { [`${field}.status`]: { $ne: "building" } },
        {
          [`${field}.startedAt`]: {
            $lt: new Date(now.getTime() - ZIP_STALE_MS),
          },
        },
      ],
    },
    { $set: { [field]: job } },
  );
  if (claimed.modifiedCount === 0) return publicZip(sheet.zips?.[which]);

  const finish = async (set: Partial<SheetZipJob>) => {
    await collections.studioSheet.updateOne(
      { _id: sheet._id, [`${field}.key`]: job.key },
      {
        $set: Object.fromEntries(
          Object.entries({ ...set, finishedAt: new Date() }).map(([k, v]) => [
            `${field}.${k}`,
            v,
          ]),
        ),
      },
    );
  };
  void sheetStorage
    .callMediaWorker<{ files: number; bytes: number }>("/zip", {
      entries,
      destKey: job.key,
    })
    .then((result) => finish({ status: "ready", bytes: result?.bytes ?? null }))
    .catch(async (error) => {
      console.error("[sheet] zip failed", sheet._id, error);
      await finish({ status: "failed", error: "Couldn't build the zip." });
    });
  return publicZip(job);
}

export async function startStudioZip(
  userId: string,
  sheetId: string,
  which: "selected" | "finals",
) {
  const studio = await requireStudio(userId, "production.manage");
  const sheet = await loadStudioSheet(studio.id, sheetId);
  return startZip(sheet, which);
}

async function zipUrl(
  sheet: StudioSheetDoc,
  which: "selected" | "finals",
  downloadName: string,
) {
  const job = zipIsLive(sheet.zips?.[which]);
  if (job?.status !== "ready") throw new NotFoundError("The zip isn't ready.");
  return sheetStorage.signedReadUrl(job.key, {
    downloadName: `${downloadName.replace(/[^\w -]+/g, "").trim() || "photos"}.zip`,
  });
}

export async function studioZipUrl(
  userId: string,
  sheetId: string,
  which: "selected" | "finals",
) {
  const studio = await requireStudio(userId, "production.manage");
  const sheet = await loadStudioSheet(studio.id, sheetId);
  return zipUrl(
    sheet,
    which,
    `${sheet.clientName} ${which === "selected" ? "selected originals" : "finals"}`,
  );
}

// ---------------------------------------------------------------------------
// Media worker callback
// ---------------------------------------------------------------------------

export type MediaResult =
  | {
      key: string;
      status: "ready";
      previewKey: string;
      thumbKey: string;
      width?: number;
      height?: number;
      size?: number;
    }
  | { key: string; status: "failed"; error?: string };

export function verifyMediaSignature(raw: string, signature: string | null) {
  if (!env.MEDIA_WORKER_SECRET || !signature) return false;
  const expected = Buffer.from(
    createHmac("sha256", env.MEDIA_WORKER_SECRET).update(raw).digest("hex"),
  );
  const actual = Buffer.from(signature);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Applies a worker result to the original or edit it belongs to. */
export async function applyMediaResult(result: MediaResult) {
  const now = new Date();
  if (result.key.includes("/originals/")) {
    const update =
      result.status === "ready"
        ? {
            status: "ready" as const,
            previewKey: result.previewKey,
            thumbKey: result.thumbKey,
            width: result.width ?? null,
            height: result.height ?? null,
            ...(result.size ? { size: result.size } : {}),
            error: null,
            updatedAt: now,
          }
        : {
            status: "failed" as const,
            error: "We couldn't read this photo.",
            updatedAt: now,
          };
    const { matchedCount } = await collections.studioSheetPhoto.updateOne(
      { originalKey: result.key },
      { $set: update },
    );
    return { matched: matchedCount > 0 };
  }
  if (result.key.includes("/edits/")) {
    const { matchedCount } = await collections.studioSheetPhoto.updateOne(
      { "edit.key": result.key },
      {
        $set:
          result.status === "ready"
            ? {
                "edit.status": "ready",
                "edit.previewKey": result.previewKey,
                "edit.thumbKey": result.thumbKey,
                ...(result.size ? { "edit.size": result.size } : {}),
                updatedAt: now,
              }
            : { "edit.status": "failed", updatedAt: now },
      },
    );
    return { matched: matchedCount > 0 };
  }
  return { matched: false };
}

// ---------------------------------------------------------------------------
// Client page (/s/[slug])
// ---------------------------------------------------------------------------

function accessValue(slug: string, pin: string) {
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(`sheet:${slug}:${pin}`)
    .digest("base64url");
}

function hasAccess(sheet: StudioSheetDoc, cookieValue: string | undefined) {
  if (!sheet.pin) return true;
  if (!cookieValue) return false;
  const expected = Buffer.from(accessValue(sheet.slug, sheet.pin));
  const actual = Buffer.from(cookieValue);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

async function requirePublicSheet(
  slug: string,
  cookieValue: string | undefined,
) {
  const sheet = await collections.studioSheet.findOne({ slug });
  if (!sheet) throw new NotFoundError("This link isn't valid.");
  if (sheet.status === "closed") {
    throw new BadRequestError("This Contact Sheet has been closed.");
  }
  if (!hasAccess(sheet, cookieValue)) {
    throw new ForbiddenError("Enter the PIN first.");
  }
  return sheet;
}

export async function unlockSheet(slug: string, pin: string) {
  const sheet = await collections.studioSheet.findOne(
    { slug },
    { projection: { pin: 1, status: 1 } },
  );
  if (!sheet) throw new NotFoundError("This link isn't valid.");
  if (!sheet.pin) return accessValue(slug, "");
  const filter = { _id: sheet._id };
  await reserveAttempt(collections.studioSheet, filter, PIN_LOCK_FIELDS);
  const ok = timingSafeEqual(
    Buffer.from(pin.padEnd(8)),
    Buffer.from(sheet.pin.padEnd(8)),
  );
  if (!ok) {
    throw await wrongAttemptError(
      collections.studioSheet,
      filter,
      PIN_LOCK_FIELDS,
      "That PIN isn't right. Check with your photographer.",
    );
  }
  await clearAttempts(collections.studioSheet, filter, PIN_LOCK_FIELDS);
  return accessValue(slug, sheet.pin);
}

export type PublicSheetPhoto = {
  id: string;
  setName: string;
  filename: string;
  thumbUrl: string;
  width: number | null;
  height: number | null;
  loved: boolean;
  note: string | null;
};

export type PublicFinal = {
  id: string;
  filename: string;
  thumbUrl: string | null;
};

/**
 * What the client page needs. Locked sheets return only the names, so a
 * wrong guess reveals nothing. Originals are never exposed: the grid uses
 * thumbs, the viewer previews (watermarked if set), finals the edits.
 */
export async function getPublicSheet(
  slug: string,
  cookieValue: string | undefined,
) {
  const sheet = await collections.studioSheet.findOne({ slug });
  if (!sheet) return null;
  const studio = await collections.studio.findOne(
    { _id: sheet.studioId },
    { projection: { name: 1 } },
  );
  const base = {
    studioName: studio?.name ?? "Your photographer",
    title: sheet.title,
    clientName: sheet.clientName,
  };
  if (sheet.status === "closed") return { ...base, state: "closed" as const };
  if (!hasAccess(sheet, cookieValue))
    return { ...base, state: "locked" as const };

  const photos = await collections.studioSheetPhoto
    .find({ sheetId: sheet._id })
    .sort({ order: 1 })
    .toArray();
  const selectable = photos.filter(
    (p) => p.kind === "original" && p.status === "ready" && p.thumbKey,
  );
  const finals =
    sheet.status === "delivered"
      ? photos.filter((p) => p.edit?.status === "ready")
      : [];
  const urls = await signKeys([
    ...selectable.map((p) => p.thumbKey),
    ...finals.map((p) => p.edit?.thumbKey),
  ]);

  const now = new Date();
  if (
    !sheet.lastViewedAt ||
    now.getTime() - sheet.lastViewedAt.getTime() > 60_000
  ) {
    await collections.studioSheet.updateOne(
      { _id: sheet._id },
      { $set: { lastViewedAt: now } },
    );
  }

  return {
    ...base,
    state: "open" as const,
    slug: sheet.slug,
    status: sheet.status,
    round: sheet.round,
    message: sheet.message,
    selectionLimit: sheet.selectionLimit,
    submittedAt: sheet.submittedAt,
    photos: selectable.map(
      (p): PublicSheetPhoto => ({
        id: p._id,
        setName: p.setName,
        filename: p.filename,
        thumbUrl: urls.get(p.thumbKey ?? "") ?? "",
        width: p.width,
        height: p.height,
        loved: p.loved,
        note: p.note,
      }),
    ),
    finals: finals.map(
      (p): PublicFinal => ({
        id: p._id,
        filename: p.edit?.filename ?? p.filename,
        thumbUrl: p.edit?.thumbKey ? (urls.get(p.edit.thumbKey) ?? null) : null,
      }),
    ),
    finalsZip:
      sheet.status === "delivered" ? publicZip(sheet.zips?.finals) : null,
  };
}

export type PublicSheet = NonNullable<
  Awaited<ReturnType<typeof getPublicSheet>>
>;

/** Large preview for the viewer (or an edit, once delivered). */
export async function publicImageUrl(
  slug: string,
  cookieValue: string | undefined,
  photoId: string,
  size: "preview" | "final" | "download",
) {
  const sheet = await requirePublicSheet(slug, cookieValue);
  const photo = await collections.studioSheetPhoto.findOne({
    _id: photoId,
    sheetId: sheet._id,
  });
  if (!photo) throw new NotFoundError("Photo not found.");
  if (size === "preview") {
    if (photo.kind !== "original" || !photo.previewKey)
      throw new NotFoundError("Photo not found.");
    return sheetStorage.signedReadUrl(photo.previewKey, {
      expiresAt: batchExpiry(),
    });
  }
  if (sheet.status !== "delivered" || photo.edit?.status !== "ready") {
    throw new NotFoundError("Photo not found.");
  }
  if (size === "final") {
    if (!photo.edit.previewKey) throw new NotFoundError("Photo not found.");
    return sheetStorage.signedReadUrl(photo.edit.previewKey, {
      expiresAt: batchExpiry(),
    });
  }
  return sheetStorage.signedReadUrl(photo.edit.key, {
    downloadName: photo.edit.filename,
  });
}

/**
 * Sets (not toggles) one heart, so a retried request can't flip it back.
 * Over the studio's limit the heart is refused.
 */
export async function setLove(
  slug: string,
  cookieValue: string | undefined,
  photoId: string,
  loved: boolean,
) {
  const sheet = await requirePublicSheet(slug, cookieValue);
  if (sheet.status !== "selecting") {
    throw new BadRequestError(
      "Your selection was already sent. Ask your photographer to reopen it.",
    );
  }
  const filter = {
    _id: photoId,
    sheetId: sheet._id,
    kind: "original" as const,
  };
  const result = await collections.studioSheetPhoto.updateOne(filter, {
    $set: loved
      ? { loved: true, lovedAt: new Date(), lovedRound: sheet.round }
      : { loved: false, lovedAt: null, lovedRound: null },
  });
  if (result.matchedCount === 0) throw new NotFoundError("Photo not found.");

  let count = await collections.studioSheetPhoto.countDocuments({
    sheetId: sheet._id,
    kind: "original",
    loved: true,
  });
  if (loved && sheet.selectionLimit && count > sheet.selectionLimit) {
    if (result.modifiedCount > 0) {
      await collections.studioSheetPhoto.updateOne(filter, {
        $set: { loved: false, lovedAt: null, lovedRound: null },
      });
      count -= 1;
    }
    throw new BadRequestError(
      `You can pick up to ${sheet.selectionLimit} photos. Remove one to add another.`,
    );
  }
  if (result.modifiedCount > 0) await touchSheet(sheet._id);
  return { loved, count };
}

export async function setNote(
  slug: string,
  cookieValue: string | undefined,
  photoId: string,
  note: string | null,
) {
  const sheet = await requirePublicSheet(slug, cookieValue);
  if (sheet.status !== "selecting") {
    throw new BadRequestError("Your selection was already sent.");
  }
  const result = await collections.studioSheetPhoto.updateOne(
    { _id: photoId, sheetId: sheet._id, kind: "original" },
    { $set: { note } },
  );
  if (result.matchedCount === 0) throw new NotFoundError("Photo not found.");
}

/** Locks the hearts and tells the studio (in-app + email). */
export async function submitSelection(
  slug: string,
  cookieValue: string | undefined,
  message: string | null,
) {
  const sheet = await requirePublicSheet(slug, cookieValue);
  const count = await collections.studioSheetPhoto.countDocuments({
    sheetId: sheet._id,
    kind: "original",
    loved: true,
  });
  if (count === 0) throw new BadRequestError("Pick at least one photo first.");

  const now = new Date();
  const result = await collections.studioSheet.updateOne(
    { _id: sheet._id, status: "selecting" as SheetStatus },
    {
      $set: {
        status: "submitted",
        submittedAt: now,
        submitMessage: message,
        updatedAt: now,
      },
    },
  );
  if (result.modifiedCount === 0) {
    // Double-tap or a second device: already sent, nothing more to do.
    return { count, alreadySent: true };
  }

  const link = `/studio/contact-sheets/${sheet._id}`;
  await notifyStudioOwner(
    sheet.studioId,
    {
      type: "sheet_submitted",
      title: `${sheet.clientName} picked ${count} photo${count === 1 ? "" : "s"}`,
      body: sheet.title,
      link,
    },
    {
      email: {
        subject: `${sheet.clientName} sent their photo selection (${count})`,
        preview: `${count} photos selected on "${sheet.title}".`,
        heading: `${sheet.clientName} picked ${count} photo${count === 1 ? "" : "s"}`,
        lines: [
          `${sheet.clientName} sent their selection for "${sheet.title}".`,
          ...(message ? [`Their note: "${message}"`] : []),
          "Open the Contact Sheet to download the selected originals in one zip, or copy the filenames into Lightroom.",
        ],
        cta: {
          label: "Open Contact Sheet",
          url: `${env.NEXT_PUBLIC_BASE_URL}${link}`,
        },
      },
    },
  );
  return { count, alreadySent: false };
}

export async function startFinalsZip(
  slug: string,
  cookieValue: string | undefined,
) {
  const sheet = await requirePublicSheet(slug, cookieValue);
  if (sheet.status !== "delivered")
    throw new NotFoundError("Your photos aren't ready yet.");
  return startZip(sheet, "finals");
}

export async function finalsZipUrl(
  slug: string,
  cookieValue: string | undefined,
) {
  const sheet = await requirePublicSheet(slug, cookieValue);
  if (sheet.status !== "delivered")
    throw new NotFoundError("Your photos aren't ready yet.");
  return zipUrl(sheet, "finals", sheet.title);
}

export async function getFinalsZipStatus(
  slug: string,
  cookieValue: string | undefined,
) {
  const sheet = await requirePublicSheet(slug, cookieValue);
  return publicZip(sheet.zips?.finals);
}
