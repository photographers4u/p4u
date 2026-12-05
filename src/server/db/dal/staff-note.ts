import { collections } from "@/server/db";
import { newId } from "@/server/db/helpers/base-column";
import { toRecord } from "@/server/db/helpers/mongo";
import type { StaffNoteDoc } from "@/server/db/schema";
import type { StaffActor } from "./staff-activity";

export type StaffNoteRecord = Omit<StaffNoteDoc, "_id"> & { id: string };

export const staffNoteDal = {
  async create(actor: StaffActor, photographerId: string, body: string) {
    const doc: StaffNoteDoc = {
      _id: newId(),
      photographerId,
      authorId: actor.id,
      authorName: actor.name,
      body,
      createdAt: new Date(),
    };
    await collections.staffNote.insertOne(doc);
    return toRecord(doc) as StaffNoteRecord;
  },

  async listByPhotographer(
    photographerId: string,
    limit = 50,
  ): Promise<StaffNoteRecord[]> {
    const docs = await collections.staffNote
      .find({ photographerId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .toArray();
    return docs.map((doc) => toRecord(doc) as StaffNoteRecord);
  },
};
