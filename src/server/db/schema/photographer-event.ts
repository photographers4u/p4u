import type { PrimaryKeyFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

/**
 * `contact_*` events are real contacts by signed-in people. `gated_*` events
 * are signed-out visitors clicking a contact button and being sent to sign in:
 * intent to reach out, not a contact (they never see the number).
 */
export const photographerEventTypeEnum = [
  "view",
  "contact_call",
  "contact_email",
  "gated_call",
  "gated_email",
] as const;

export type PhotographerEventDoc = PrimaryKeyFields & {
  /** References `app_photographer._id` (cascade delete). */
  photographerId: string;
  /** References `app_user._id` (set null on delete). */
  viewerUserId: string | null;
  eventType: (typeof photographerEventTypeEnum)[number];
  createdAt: Date;
};

export const photographerEvent = defineCollection({
  name: collectionName("photographer_event"),
  validator: jsonSchema(["photographerId", "eventType", "createdAt"], {
    photographerId: field("string"),
    viewerUserId: nullableField("string"),
    eventType: enumField(photographerEventTypeEnum),
    createdAt: field("date"),
  }),
  indexes: [
    {
      key: { photographerId: 1, eventType: 1, createdAt: 1 },
      name: "photographer_event_photographer_type_created_idx",
    },
    {
      key: { createdAt: 1, eventType: 1 },
      name: "photographer_event_created_type_idx",
    },
    {
      key: { viewerUserId: 1, eventType: 1 },
      name: "photographer_event_viewer_type_idx",
    },
  ],
});
