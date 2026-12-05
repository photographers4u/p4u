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
 * Everything a staff member (admin or sales) can do to a photographer from
 * the admin panel. Append-only: a row is written after the action succeeds
 * and is never updated, so it doubles as the audit trail.
 */
export const staffActivityActionEnum = [
  "photographer_created",
  "photographer_approved",
  "photographer_rejected",
  "photographer_on_hold",
  "photographer_featured",
  "photographer_unfeatured",
  "photographer_profile_edited",
  "photographer_avatar_updated",
  "photographer_contact_updated",
  "photographer_specialities_updated",
  "photographer_portfolio_updated",
] as const;

export type StaffActivityAction = (typeof staffActivityActionEnum)[number];

export type StaffActivityDoc = PrimaryKeyFields & {
  /** References `app_user._id` of the staff member who acted. */
  actorId: string;
  /** Name and role at the time, so the trail survives renames and deletes. */
  actorName: string;
  actorRole: string | null;
  action: StaffActivityAction;
  /** References `app_photographer._id`. */
  photographerId: string;
  photographerName: string | null;
  createdAt: Date;
};

export const staffActivity = defineCollection({
  name: collectionName("staff_activity"),
  validator: jsonSchema(
    ["actorId", "actorName", "action", "photographerId", "createdAt"],
    {
      actorId: field("string"),
      actorName: field("string"),
      actorRole: nullableField("string"),
      action: enumField(staffActivityActionEnum),
      photographerId: field("string"),
      photographerName: nullableField("string"),
      createdAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { createdAt: -1 },
      name: "staff_activity_created_idx",
    },
    {
      key: { actorId: 1, createdAt: -1 },
      name: "staff_activity_actor_created_idx",
    },
    {
      key: { photographerId: 1, createdAt: -1 },
      name: "staff_activity_photographer_created_idx",
    },
  ],
});
