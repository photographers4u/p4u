import { bookmarkIdentifierValues } from "@/zod/helpers";
import type { PrimaryKeyFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  jsonSchema,
} from "../helpers/mongo";

export const bookmarkIdentifierEnum = bookmarkIdentifierValues;

export type BookmarkDoc = PrimaryKeyFields & {
  /** References `app_user._id` (cascade delete). */
  userId: string;
  identifier: (typeof bookmarkIdentifierValues)[number];
  value: string;
  createdAt: Date;
};

export const bookmarks = defineCollection({
  name: collectionName("bookmark"),
  validator: jsonSchema(["userId", "identifier", "value", "createdAt"], {
    userId: field("string"),
    identifier: enumField(bookmarkIdentifierValues),
    value: field("string"),
    createdAt: field("date"),
  }),
  indexes: [
    {
      key: { userId: 1, identifier: 1, value: 1 },
      name: "bookmark_user_identifier_value_unique",
      unique: true,
    },
    { key: { identifier: 1, value: 1 }, name: "bookmark_target_idx" },
  ],
});
