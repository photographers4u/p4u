import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  jsonSchema,
} from "../helpers/mongo";

export const devicePlatformValues = ["android", "ios", "web"] as const;
export type DevicePlatform = (typeof devicePlatformValues)[number];

/**
 * A push-notification target: one FCM registration token per app install or
 * browser. Tokens move between accounts when someone signs in as another user
 * on the same phone, so the token (not the user) is unique.
 */
export type UserDeviceDoc = PrimaryKeyFields &
  TimestampFields & {
    /** References `app_user._id` (cascade delete). */
    userId: string;
    token: string;
    platform: DevicePlatform;
    appVersion: string | null;
    lastSeenAt: Date;
  };

export const userDevice = defineCollection({
  name: collectionName("user_device"),
  validator: jsonSchema(["userId", "token", "platform"], {
    userId: field("string"),
    token: field("string"),
    platform: enumField(devicePlatformValues),
  }),
  indexes: [
    { key: { token: 1 }, name: "user_device_token_unique", unique: true },
    { key: { userId: 1 }, name: "user_device_user_idx" },
  ],
});
