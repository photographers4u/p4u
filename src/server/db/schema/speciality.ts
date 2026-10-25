import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import { defineCollection, field, jsonSchema } from "../helpers/mongo";

export type SpecialityDoc = PrimaryKeyFields &
  TimestampFields & {
    name: string;
    slug: string;
  };

export const speciality = defineCollection({
  name: collectionName("speciality"),
  validator: jsonSchema(["name", "slug", "createdAt", "updatedAt"], {
    name: field("string"),
    slug: field("string"),
    createdAt: field("date"),
    updatedAt: field("date"),
  }),
  indexes: [
    { key: { name: 1 }, name: "speciality_name_unique", unique: true },
    { key: { slug: 1 }, name: "speciality_slug_unique", unique: true },
  ],
});
