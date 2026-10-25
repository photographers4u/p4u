import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  field,
  intField,
  jsonSchema,
} from "../helpers/mongo";

export type PhotographerSpecialityDoc = PrimaryKeyFields &
  TimestampFields & {
    /** References `app_photographer._id` (cascade delete). */
    photographerId: string;
    /** References `app_speciality._id` (cascade delete). */
    specialityId: string;
    startingPrice: number;
  };

export const photographerSpeciality = defineCollection({
  name: collectionName("photographer_speciality"),
  validator: jsonSchema(
    [
      "photographerId",
      "specialityId",
      "startingPrice",
      "createdAt",
      "updatedAt",
    ],
    {
      photographerId: field("string"),
      specialityId: field("string"),
      startingPrice: intField(),
      createdAt: field("date"),
      updatedAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { photographerId: 1, specialityId: 1 },
      name: "photographer_speciality_unique",
      unique: true,
    },
    {
      key: { specialityId: 1 },
      name: "photographer_speciality_specialityId_idx",
    },
  ],
});
