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
import type { SpecialityDoc } from "@/server/db/schema";

export type SpecialityRecord = RecordOf<SpecialityDoc>;
export type CreateSpecialityData = Omit<
  SpecialityRecord,
  "id" | "createdAt" | "updatedAt"
>;

export const specialityDal = {
  async create(
    data: CreateSpecialityData,
    session?: DBClient,
  ): Promise<SpecialityRecord | null> {
    const doc: SpecialityDoc = {
      ...primaryKeyFields(),
      ...timestampFields(),
      name: data.name,
      slug: data.slug,
    };

    await collections.speciality.insertOne(doc, { session });

    return toRecord(doc);
  },

  async getAll(session?: DBClient): Promise<SpecialityRecord[]> {
    const docs = await collections.speciality
      .find({}, { collation: textSortCollation, session })
      .sort({ name: 1 })
      .toArray();

    return docs.map(toRecord);
  },

  async getByName(
    name: string,
    session?: DBClient,
  ): Promise<SpecialityRecord | null> {
    const doc = await collections.speciality.findOne({ name }, { session });

    return doc ? toRecord(doc) : null;
  },

  async getByNames(
    names: string[],
    session?: DBClient,
  ): Promise<SpecialityRecord[]> {
    if (names.length === 0) {
      return [];
    }

    const docs = await collections.speciality
      .find({ name: { $in: names } }, { session })
      .toArray();

    return docs.map(toRecord);
  },

  async getBySlugs(
    slugs: string[],
    session?: DBClient,
  ): Promise<SpecialityRecord[]> {
    if (slugs.length === 0) {
      return [];
    }

    const docs = await collections.speciality
      .find({ slug: { $in: slugs } }, { session })
      .toArray();

    return docs.map(toRecord);
  },

  async getByIds(
    ids: string[],
    session?: DBClient,
  ): Promise<SpecialityRecord[]> {
    if (ids.length === 0) {
      return [];
    }

    const docs = await collections.speciality
      .find({ _id: { $in: ids } }, { session })
      .toArray();

    return docs.map(toRecord);
  },
};
