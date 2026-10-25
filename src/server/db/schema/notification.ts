import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  field,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

export type NotificationDoc = PrimaryKeyFields &
  TimestampFields & {
    /** References `app_user._id` (cascade delete). */
    userId: string;
    type: string;
    title: string;
    body: string | null;
    link: string | null;
    readAt: Date | null;
  };

export const notification = defineCollection({
  name: collectionName("notification"),
  validator: jsonSchema(["userId", "type", "title", "createdAt", "updatedAt"], {
    userId: field("string"),
    type: field("string"),
    title: field("string"),
    body: nullableField("string"),
    link: nullableField("string"),
    readAt: nullableField("date"),
    createdAt: field("date"),
    updatedAt: field("date"),
  }),
  indexes: [
    { key: { userId: 1, createdAt: -1 }, name: "notification_userId_idx" },
  ],
});
