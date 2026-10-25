import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  field,
  intField,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

export type PhotographerUploadDoc = PrimaryKeyFields &
  TimestampFields & {
    /** References `app_photographer._id` (cascade delete). */
    photographerId: string;
    displayOrder: number;
    pinnedAt: Date | null;
    imageUrl: string;
    storageFileId: string | null;
  };

export const photographerUpload = defineCollection({
  name: collectionName("photographer_upload"),
  validator: jsonSchema(
    ["photographerId", "displayOrder", "imageUrl", "createdAt", "updatedAt"],
    {
      photographerId: field("string"),
      displayOrder: intField(),
      pinnedAt: nullableField("date"),
      imageUrl: field("string"),
      storageFileId: nullableField("string"),
      createdAt: field("date"),
      updatedAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { photographerId: 1, displayOrder: 1, createdAt: 1 },
      name: "photographer_upload_photographerId_order_idx",
    },
  ],
});
