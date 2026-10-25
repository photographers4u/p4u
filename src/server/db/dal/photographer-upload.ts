import type { Document } from "mongodb";
import { collections, type DBClient } from "@/server/db";
import {
  primaryKeyFields,
  timestampFields,
} from "@/server/db/helpers/base-column";
import {
  definedFields,
  type RecordOf,
  toRecord,
} from "@/server/db/helpers/mongo";
import type { PhotographerUploadDoc } from "@/server/db/schema";

export type PhotographerUploadRecord = RecordOf<PhotographerUploadDoc>;
export type CreatePhotographerUploadData = Omit<
  PhotographerUploadRecord,
  | "id"
  | "createdAt"
  | "updatedAt"
  | "displayOrder"
  | "pinnedAt"
  | "storageFileId"
> &
  Partial<
    Pick<
      PhotographerUploadRecord,
      "displayOrder" | "pinnedAt" | "storageFileId"
    >
  >;
export type UpdatePhotographerUploadData =
  Partial<CreatePhotographerUploadData>;

const displayOrderSort = { displayOrder: 1, createdAt: 1 } as const;

// `case when pinned_at is not null then 0 else 1 end, pinned_at desc nulls last,
// display_order, created_at`
const pinRankStage = {
  $addFields: {
    _pinRank: {
      $cond: [{ $eq: [{ $ifNull: ["$pinnedAt", null] }, null] }, 1, 0],
    },
  },
};
const pinnedFirstSort = {
  _pinRank: 1,
  pinnedAt: -1,
  ...displayOrderSort,
} as const;

function pinnedFirstPipeline(match: Document, leadingSort: Document = {}) {
  return [
    { $match: match },
    pinRankStage,
    { $sort: { ...leadingSort, ...pinnedFirstSort } },
    { $project: { _pinRank: 0 } },
  ];
}

function buildDoc(
  data: CreatePhotographerUploadData,
  now = new Date(),
): PhotographerUploadDoc {
  return {
    ...primaryKeyFields(),
    ...timestampFields(now),
    displayOrder: 0,
    pinnedAt: null,
    storageFileId: null,
    ...definedFields(data),
  };
}

export const photographerUploadDal = {
  async create(
    data: CreatePhotographerUploadData,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord | null> {
    const doc = buildDoc(data);

    await collections.photographerUpload.insertOne(doc, { session });

    return toRecord(doc);
  },

  async createMany(
    data: CreatePhotographerUploadData[],
    session?: DBClient,
  ): Promise<PhotographerUploadRecord[]> {
    if (data.length === 0) {
      return [];
    }

    const now = new Date();
    const docs = data.map((row) => buildDoc(row, now));

    await collections.photographerUpload.insertMany(docs, { session });

    return docs.map(toRecord);
  },

  async deleteById(
    id: string,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord | null> {
    const doc = await collections.photographerUpload.findOneAndDelete(
      { _id: id },
      { session },
    );

    return doc ? toRecord(doc) : null;
  },

  async deleteAllByPhotographerId(
    photographerId: string,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord[]> {
    const docs = await collections.photographerUpload
      .find({ photographerId }, { session })
      .toArray();

    if (docs.length > 0) {
      await collections.photographerUpload.deleteMany(
        { _id: { $in: docs.map((doc) => doc._id) } },
        { session },
      );
    }

    return docs.map(toRecord);
  },

  async getById(
    id: string,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord | null> {
    const doc = await collections.photographerUpload.findOne(
      { _id: id },
      { session },
    );

    return doc ? toRecord(doc) : null;
  },

  async getByPhotographerId(
    photographerId: string,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord[]> {
    const docs = await collections.photographerUpload
      .aggregate<PhotographerUploadDoc>(
        pinnedFirstPipeline({ photographerId }),
        { session },
      )
      .toArray();

    return docs.map(toRecord);
  },

  async getByPhotographerIdInDisplayOrder(
    photographerId: string,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord[]> {
    const docs = await collections.photographerUpload
      .find({ photographerId }, { session })
      .sort(displayOrderSort)
      .toArray();

    return docs.map(toRecord);
  },

  async getPinnedByPhotographerId(
    photographerId: string,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord[]> {
    const docs = await collections.photographerUpload
      .find({ photographerId, pinnedAt: { $ne: null } }, { session })
      .sort({ pinnedAt: 1, ...displayOrderSort })
      .toArray();

    return docs.map(toRecord);
  },

  async getByPhotographerIds(
    photographerIds: string[],
    session?: DBClient,
  ): Promise<PhotographerUploadRecord[]> {
    if (photographerIds.length === 0) {
      return [];
    }

    const docs = await collections.photographerUpload
      .aggregate<PhotographerUploadDoc>(
        pinnedFirstPipeline(
          { photographerId: { $in: photographerIds } },
          { photographerId: 1 },
        ),
        { session },
      )
      .toArray();

    return docs.map(toRecord);
  },

  async getPreviewByPhotographerIds(
    photographerIds: string[],
    limitPerPhotographer = 3,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord[]> {
    if (photographerIds.length === 0 || limitPerPhotographer < 1) {
      return [];
    }

    // row_number() over (partition by photographer_id order by <pinned first>)
    // <= limit. `$documentNumber` only accepts a single sort key, so sort
    // first and keep the first N of each group (`$push` preserves order).
    const docs = await collections.photographerUpload
      .aggregate<PhotographerUploadDoc>(
        [
          { $match: { photographerId: { $in: photographerIds } } },
          pinRankStage,
          { $sort: { photographerId: 1, ...pinnedFirstSort } },
          { $group: { _id: "$photographerId", uploads: { $push: "$$ROOT" } } },
          {
            $project: {
              uploads: { $slice: ["$uploads", limitPerPhotographer] },
            },
          },
          { $unwind: "$uploads" },
          { $replaceRoot: { newRoot: "$uploads" } },
          { $sort: { photographerId: 1, ...pinnedFirstSort } },
          { $project: { _pinRank: 0 } },
        ],
        { session },
      )
      .toArray();

    return docs.map(toRecord);
  },

  async updateById(
    id: string,
    data: UpdatePhotographerUploadData,
    session?: DBClient,
  ): Promise<PhotographerUploadRecord | null> {
    const doc = await collections.photographerUpload.findOneAndUpdate(
      { _id: id },
      {
        $set: {
          ...definedFields(data),
          updatedAt: new Date(),
        },
      },
      { returnDocument: "after", session },
    );

    return doc ? toRecord(doc) : null;
  },

  async getCountByPhotographerId(
    photographerId: string,
    session?: DBClient,
  ): Promise<number> {
    return collections.photographerUpload.countDocuments(
      { photographerId },
      { session },
    );
  },

  async getTotalCount(session?: DBClient): Promise<number> {
    return collections.photographerUpload.countDocuments({}, { session });
  },
};
