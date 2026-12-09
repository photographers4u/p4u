import {
  type AdminBroadcastStatus,
  adminBroadcastStatusValues,
} from "@/zod/schema/admin-broadcast";
import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  intField,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

/**
 * A notification an admin sends to one user or to everyone, now or at
 * `sendAt`. Each recipient gets an `announcement` in-app notification plus a
 * push. `scheduled` -> `sending` is claimed atomically, so a broadcast is
 * delivered at most once; one that stays `sending` after a crash is left for
 * an admin to look at rather than retried (a retry would resend to everyone).
 */
export type AdminBroadcastDoc = PrimaryKeyFields &
  TimestampFields & {
    title: string;
    body: string;
    /** Site path or https URL the notification opens. */
    link: string | null;
    audience: { kind: "user"; userId: string } | { kind: "all" };
    status: AdminBroadcastStatus;
    /** When it goes out (the creation time for "send now"). */
    sendAt: Date;
    /** References `app_user._id` of the admin who created it. */
    createdBy: string;
    counts: {
      /** Users it was addressed to (banned users excluded). */
      recipients: number;
      /** In-app notifications written. */
      notified: number;
      /** Devices a push reached. */
      pushed: number;
    };
    sentAt: Date | null;
    error: string | null;
  };

export const adminBroadcast = defineCollection({
  name: collectionName("admin_broadcast"),
  validator: jsonSchema(
    [
      "title",
      "body",
      "audience",
      "status",
      "sendAt",
      "createdBy",
      "counts",
      "createdAt",
      "updatedAt",
    ],
    {
      title: field("string"),
      body: field("string"),
      link: nullableField("string"),
      audience: {
        bsonType: "object",
        required: ["kind"],
        properties: {
          kind: enumField(["user", "all"]),
          userId: field("string"),
        },
      },
      status: enumField(adminBroadcastStatusValues),
      sendAt: field("date"),
      createdBy: field("string"),
      counts: {
        bsonType: "object",
        required: ["recipients", "notified", "pushed"],
        properties: {
          recipients: intField(),
          notified: intField(),
          pushed: intField(),
        },
      },
      sentAt: nullableField("date"),
      error: nullableField("string"),
      createdAt: field("date"),
      updatedAt: field("date"),
    },
  ),
  indexes: [
    // The cron claim: scheduled broadcasts that are due.
    {
      key: { status: 1, sendAt: 1 },
      name: "admin_broadcast_status_send_at_idx",
    },
    { key: { createdAt: -1 }, name: "admin_broadcast_created_idx" },
  ],
});
