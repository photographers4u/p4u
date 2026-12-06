import {
  type SheetPhotoStatus,
  type SheetStatus,
  sheetPhotoStatusValues,
  sheetStatusValues,
} from "@/lib/contact-sheet";
import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  intField,
  jsonSchema,
} from "../helpers/mongo";

/** A zip the media worker builds in the private bucket. */
export type SheetZipJob = {
  status: "building" | "ready" | "failed";
  key: string;
  files: number;
  bytes: number | null;
  round: number;
  startedAt: Date;
  finishedAt: Date | null;
  error: string | null;
};

/**
 * One Contact Sheet per client per studio (unique on studioId +
 * clientPhone): the link /s/[slug] the client picks photos on and later
 * downloads finals from. A returning client gets a new set and round.
 */
export type StudioSheetDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    projectId: string | null;
    title: string;
    clientName: string;
    /** E.164; the "one link per customer" key. */
    clientPhone: string;
    clientEmail: string | null;
    slug: string;
    /** 4-digit PIN, shown to the studio so it can be shared; null = open. */
    pin: string | null;
    pinFailures: number;
    pinLockedUntil: Date | null;
    watermark: boolean;
    selectionLimit: number | null;
    /** Note from the studio shown on top of the client page. */
    message: string | null;
    status: SheetStatus;
    /** Selection round: reopening after a submit starts the next one. */
    round: number;
    submittedAt: Date | null;
    submitMessage: string | null;
    deliveredAt: Date | null;
    lastViewedAt: Date | null;
    /** Sum of original + edit sizes, for the storage quota. */
    storageBytes: number;
    zips: { selected?: SheetZipJob | null; finals?: SheetZipJob | null };
    createdBy: string;
  };

/** One photo on a sheet: the original, its previews and its edit. */
export type StudioSheetPhotoDoc = PrimaryKeyFields &
  TimestampFields & {
    sheetId: string;
    studioId: string;
    /** "original" = uploaded for selection; "extra" = an unmatched edit. */
    kind: "original" | "extra";
    setName: string;
    filename: string;
    /** Lower-case name without extension: matches edits to originals. */
    stem: string;
    order: number;
    originalKey: string | null;
    isRaw: boolean;
    size: number;
    contentType: string | null;
    status: SheetPhotoStatus;
    previewKey: string | null;
    thumbKey: string | null;
    width: number | null;
    height: number | null;
    error: string | null;
    loved: boolean;
    lovedAt: Date | null;
    /** Round the heart was given in. */
    lovedRound: number | null;
    note: string | null;
    edit: {
      key: string;
      filename: string;
      size: number;
      status: SheetPhotoStatus;
      previewKey: string | null;
      thumbKey: string | null;
      uploadedAt: Date;
    } | null;
  };

export const studioSheet = defineCollection({
  name: collectionName("studio_sheet"),
  validator: jsonSchema(
    ["studioId", "title", "clientName", "clientPhone", "slug", "status"],
    {
      studioId: field("string"),
      title: field("string"),
      clientName: field("string"),
      clientPhone: field("string"),
      slug: field("string"),
      status: enumField(sheetStatusValues),
      round: intField(),
    },
  ),
  indexes: [
    { key: { slug: 1 }, name: "studio_sheet_slug_unique", unique: true },
    {
      key: { studioId: 1, clientPhone: 1 },
      name: "studio_sheet_client_unique",
      unique: true,
    },
    { key: { studioId: 1, updatedAt: -1 }, name: "studio_sheet_list_idx" },
  ],
});

export const studioSheetPhoto = defineCollection({
  name: collectionName("studio_sheet_photo"),
  validator: jsonSchema(["sheetId", "studioId", "filename", "status"], {
    sheetId: field("string"),
    studioId: field("string"),
    filename: field("string"),
    kind: enumField(["original", "extra"]),
    status: enumField(sheetPhotoStatusValues),
  }),
  indexes: [
    {
      key: { sheetId: 1, order: 1 },
      name: "studio_sheet_photo_order_idx",
    },
    { key: { sheetId: 1, stem: 1 }, name: "studio_sheet_photo_stem_idx" },
    {
      key: { originalKey: 1 },
      name: "studio_sheet_photo_original_unique",
      unique: true,
      partialFilterExpression: { originalKey: { $type: "string" } },
    },
    {
      key: { "edit.key": 1 },
      name: "studio_sheet_photo_edit_idx",
      partialFilterExpression: { "edit.key": { $type: "string" } },
    },
    { key: { sheetId: 1, loved: 1 }, name: "studio_sheet_photo_loved_idx" },
  ],
});
