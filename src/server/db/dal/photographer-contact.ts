import { collections, type DBClient } from "@/server/db";
import {
  primaryKeyFields,
  timestampFields,
} from "@/server/db/helpers/base-column";
import {
  caseInsensitiveCollation,
  definedFields,
  type RecordOf,
  toRecord,
} from "@/server/db/helpers/mongo";
import type { PhotographerContactDoc } from "@/server/db/schema";

export type PhotographerContactRecord = RecordOf<PhotographerContactDoc>;
export type CreatePhotographerContactData = Omit<
  PhotographerContactRecord,
  "id" | "createdAt" | "updatedAt" | "emailVerified" | "isPublic"
> &
  Partial<Pick<PhotographerContactRecord, "emailVerified" | "isPublic">>;
export type UpdatePhotographerContactData =
  Partial<CreatePhotographerContactData>;

export const photographerContactDal = {
  async create(
    data: CreatePhotographerContactData,
    session?: DBClient,
  ): Promise<PhotographerContactRecord | null> {
    const doc: PhotographerContactDoc = {
      ...primaryKeyFields(),
      ...timestampFields(),
      emailVerified: false,
      isPublic: false,
      ...definedFields(data),
    };

    await collections.photographerContact.insertOne(doc, { session });

    return toRecord(doc);
  },

  async getByEmail(
    email: string,
    session?: DBClient,
  ): Promise<PhotographerContactRecord | null> {
    const doc = await collections.photographerContact.findOne(
      { email: email.trim().toLowerCase() },
      { collation: caseInsensitiveCollation, session },
    );

    return doc ? toRecord(doc) : null;
  },

  async getByPhone(
    phone: string,
    session?: DBClient,
  ): Promise<PhotographerContactRecord | null> {
    const doc = await collections.photographerContact.findOne(
      { phone },
      { session },
    );

    return doc ? toRecord(doc) : null;
  },

  async getByPhotographerId(
    photographerId: string,
    session?: DBClient,
  ): Promise<PhotographerContactRecord | null> {
    const doc = await collections.photographerContact.findOne(
      { photographerId },
      { session },
    );

    return doc ? toRecord(doc) : null;
  },

  async updateById(
    id: string,
    data: UpdatePhotographerContactData,
    session?: DBClient,
  ): Promise<PhotographerContactRecord | null> {
    const doc = await collections.photographerContact.findOneAndUpdate(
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
};
