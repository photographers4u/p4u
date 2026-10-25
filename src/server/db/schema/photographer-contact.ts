import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  caseInsensitiveCollation,
  defineCollection,
  field,
  jsonSchema,
} from "../helpers/mongo";

export type PhotographerContactDoc = PrimaryKeyFields &
  TimestampFields & {
    /** References `app_photographer._id` (unique, cascade delete). */
    photographerId: string;
    phone: string;
    email: string;
    emailVerified: boolean;
    isPublic: boolean;
  };

export const photographerContact = defineCollection({
  name: collectionName("photographer_contact"),
  validator: jsonSchema(
    [
      "photographerId",
      "phone",
      "email",
      "emailVerified",
      "isPublic",
      "createdAt",
      "updatedAt",
    ],
    {
      photographerId: field("string"),
      phone: field("string"),
      email: field("string"),
      emailVerified: field("bool"),
      isPublic: field("bool"),
      createdAt: field("date"),
      updatedAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { photographerId: 1 },
      name: "photographer_contact_photographerId_unique",
      unique: true,
    },
    {
      // Emails are stored trimmed + lowercased by the controller; the
      // case-insensitive collation keeps the old `lower(btrim(email))`
      // uniqueness guarantee.
      key: { email: 1 },
      name: "photographer_contact_email_ci_unique",
      unique: true,
      collation: caseInsensitiveCollation,
    },
  ],
});
