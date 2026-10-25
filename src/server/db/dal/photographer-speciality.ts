import type { Document } from "mongodb";
import { collections, type DBClient } from "@/server/db";
import {
  primaryKeyFields,
  timestampFields,
} from "@/server/db/helpers/base-column";
import {
  type RecordOf,
  textSortCollation,
  toRecord,
} from "@/server/db/helpers/mongo";
import {
  COLLECTIONS,
  type PhotographerSpecialityDoc,
} from "@/server/db/schema";

export type PhotographerSpecialityRecord = RecordOf<PhotographerSpecialityDoc>;
export type CreatePhotographerSpecialityData = Omit<
  PhotographerSpecialityRecord,
  "id" | "createdAt" | "updatedAt"
>;

export type PhotographerSpecialityDetailsRecord = {
  id: string;
  name: string;
  photographerId: string;
  specialityId: string;
  startingPrice: number;
};

// photographer_speciality INNER JOIN speciality
function joinSpecialityDetails(sort: Document): Document[] {
  return [
    {
      $lookup: {
        from: COLLECTIONS.speciality,
        localField: "specialityId",
        foreignField: "_id",
        as: "speciality",
      },
    },
    { $unwind: "$speciality" },
    {
      $project: {
        _id: 0,
        id: "$_id",
        name: "$speciality.name",
        photographerId: 1,
        specialityId: 1,
        startingPrice: 1,
      },
    },
    { $sort: sort },
  ];
}

export const photographerSpecialityDal = {
  async createMany(
    data: CreatePhotographerSpecialityData[],
    session?: DBClient,
  ): Promise<PhotographerSpecialityRecord[]> {
    if (data.length === 0) {
      return [];
    }

    const now = new Date();
    const docs: PhotographerSpecialityDoc[] = data.map((row) => ({
      ...primaryKeyFields(),
      ...timestampFields(now),
      photographerId: row.photographerId,
      specialityId: row.specialityId,
      startingPrice: row.startingPrice,
    }));

    await collections.photographerSpeciality.insertMany(docs, { session });

    return docs.map(toRecord);
  },

  async deleteAllByPhotographerId(
    photographerId: string,
    session?: DBClient,
  ): Promise<PhotographerSpecialityRecord[]> {
    const docs = await collections.photographerSpeciality
      .find({ photographerId }, { session })
      .toArray();

    if (docs.length > 0) {
      await collections.photographerSpeciality.deleteMany(
        { _id: { $in: docs.map((doc) => doc._id) } },
        { session },
      );
    }

    return docs.map(toRecord);
  },

  async getByPhotographerId(
    photographerId: string,
    session?: DBClient,
  ): Promise<PhotographerSpecialityDetailsRecord[]> {
    return collections.photographerSpeciality
      .aggregate<PhotographerSpecialityDetailsRecord>(
        [{ $match: { photographerId } }, ...joinSpecialityDetails({ name: 1 })],
        { collation: textSortCollation, session },
      )
      .toArray();
  },

  async getByPhotographerIds(
    photographerIds: string[],
    session?: DBClient,
  ): Promise<PhotographerSpecialityDetailsRecord[]> {
    if (photographerIds.length === 0) {
      return [];
    }

    return collections.photographerSpeciality
      .aggregate<PhotographerSpecialityDetailsRecord>(
        [
          { $match: { photographerId: { $in: photographerIds } } },
          ...joinSpecialityDetails({ photographerId: 1, name: 1 }),
        ],
        { collation: textSortCollation, session },
      )
      .toArray();
  },

  async getByPhotographerIdAndSpecialityIds(
    photographerId: string,
    specialityIds: string[],
    session?: DBClient,
  ): Promise<PhotographerSpecialityRecord[]> {
    if (specialityIds.length === 0) {
      return [];
    }

    const docs = await collections.photographerSpeciality
      .find(
        { photographerId, specialityId: { $in: specialityIds } },
        { session },
      )
      .toArray();

    return docs.map(toRecord);
  },

  async getPhotographerIdsBySpecialityIds(
    specialityIds: string[],
    session?: DBClient,
  ): Promise<string[]> {
    if (specialityIds.length === 0) {
      return [];
    }

    const photographerIds = await collections.photographerSpeciality.distinct(
      "photographerId",
      { specialityId: { $in: specialityIds } },
      { session },
    );

    return photographerIds.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  },

  async getTopSpecialities(
    limit: number,
    session?: DBClient,
  ): Promise<{ id: string; name: string; count: number }[]> {
    return collections.photographerSpeciality
      .aggregate<{ id: string; name: string; count: number }>(
        [
          { $group: { _id: "$specialityId", count: { $sum: 1 } } },
          // INNER JOIN speciality
          {
            $lookup: {
              from: COLLECTIONS.speciality,
              localField: "_id",
              foreignField: "_id",
              as: "speciality",
            },
          },
          { $unwind: "$speciality" },
          // Ties are unordered in Postgres too; sort by name to be stable.
          { $sort: { count: -1, "speciality.name": 1 } },
          { $limit: limit },
          {
            $project: {
              _id: 0,
              id: "$_id",
              name: "$speciality.name",
              count: 1,
            },
          },
        ],
        { session },
      )
      .toArray();
  },
};
