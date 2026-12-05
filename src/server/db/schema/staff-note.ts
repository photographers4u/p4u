import type { PrimaryKeyFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import { defineCollection, field, jsonSchema } from "../helpers/mongo";

export const STAFF_NOTE_MAX_LENGTH = 2000;

/**
 * Internal notes staff keep on a photographer ("called twice, no answer").
 * Never shown to the photographer. Append-only, like a case log.
 */
export type StaffNoteDoc = PrimaryKeyFields & {
  /** References `app_photographer._id`. */
  photographerId: string;
  /** References `app_user._id`; name kept so the log survives deletes. */
  authorId: string;
  authorName: string;
  body: string;
  createdAt: Date;
};

export const staffNote = defineCollection({
  name: collectionName("staff_note"),
  validator: jsonSchema(
    ["photographerId", "authorId", "authorName", "body", "createdAt"],
    {
      photographerId: field("string"),
      authorId: field("string"),
      authorName: field("string"),
      body: field("string", { maxLength: STAFF_NOTE_MAX_LENGTH }),
      createdAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { photographerId: 1, createdAt: -1 },
      name: "staff_note_photographer_created_idx",
    },
  ],
});
