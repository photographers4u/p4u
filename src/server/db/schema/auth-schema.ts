import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  field,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

// Documents are written by the better-auth MongoDB adapter (see
// `src/server/auth/index.ts`); ids are UUID strings stored in `_id`.

export type UserDoc = PrimaryKeyFields &
  TimestampFields & {
    name: string;
    email: string;
    emailVerified: boolean;
    image?: string | null;
    role?: string | null;
    banned?: boolean | null;
    banReason?: string | null;
    banExpires?: Date | null;
    /** E.164, set by the better-auth phone-number plugin. */
    phoneNumber?: string | null;
    phoneNumberVerified?: boolean | null;
  };

export type SessionDoc = PrimaryKeyFields &
  TimestampFields & {
    expiresAt: Date;
    token: string;
    ipAddress?: string | null;
    userAgent?: string | null;
    impersonatedBy?: string | null;
    /** References `app_user._id` (cascade delete). */
    userId: string;
  };

export type AccountDoc = PrimaryKeyFields &
  TimestampFields & {
    accountId: string;
    providerId: string;
    /** References `app_user._id` (cascade delete). */
    userId: string;
    accessToken?: string | null;
    refreshToken?: string | null;
    idToken?: string | null;
    accessTokenExpiresAt?: Date | null;
    refreshTokenExpiresAt?: Date | null;
    scope?: string | null;
    password?: string | null;
  };

export type VerificationDoc = PrimaryKeyFields &
  TimestampFields & {
    identifier: string;
    value: string;
    expiresAt: Date;
  };

export const user = defineCollection({
  name: collectionName("user"),
  validator: jsonSchema(["name", "email", "emailVerified"], {
    name: field("string"),
    email: field("string"),
    emailVerified: field("bool"),
    image: nullableField("string"),
    role: nullableField("string"),
    banned: nullableField("bool"),
    banReason: nullableField("string"),
    banExpires: nullableField("date"),
    phoneNumber: nullableField("string"),
    phoneNumberVerified: nullableField("bool"),
    createdAt: field("date"),
    updatedAt: field("date"),
  }),
  indexes: [
    { key: { email: 1 }, name: "user_email_unique", unique: true },
    {
      // Phone sign-in looks users up by number; only accounts that have one
      // take part in the uniqueness check.
      key: { phoneNumber: 1 },
      name: "user_phoneNumber_unique",
      unique: true,
      partialFilterExpression: { phoneNumber: { $type: "string" } },
    },
  ],
});

export const session = defineCollection({
  name: collectionName("session"),
  validator: jsonSchema(["expiresAt", "token", "userId"], {
    expiresAt: field("date"),
    token: field("string"),
    ipAddress: nullableField("string"),
    userAgent: nullableField("string"),
    impersonatedBy: nullableField("string"),
    userId: field("string"),
    createdAt: field("date"),
    updatedAt: field("date"),
  }),
  indexes: [
    { key: { token: 1 }, name: "session_token_unique", unique: true },
    { key: { userId: 1 }, name: "session_userId_idx" },
  ],
});

export const account = defineCollection({
  name: collectionName("account"),
  validator: jsonSchema(["accountId", "providerId", "userId"], {
    accountId: field("string"),
    providerId: field("string"),
    userId: field("string"),
    accessToken: nullableField("string"),
    refreshToken: nullableField("string"),
    idToken: nullableField("string"),
    accessTokenExpiresAt: nullableField("date"),
    refreshTokenExpiresAt: nullableField("date"),
    scope: nullableField("string"),
    password: nullableField("string"),
    createdAt: field("date"),
    updatedAt: field("date"),
  }),
  indexes: [{ key: { userId: 1 }, name: "account_userId_idx" }],
});

export const verification = defineCollection({
  name: collectionName("verification"),
  validator: jsonSchema(["identifier", "value", "expiresAt"], {
    identifier: field("string"),
    value: field("string"),
    expiresAt: field("date"),
    createdAt: field("date"),
    updatedAt: field("date"),
  }),
  indexes: [{ key: { identifier: 1 }, name: "verification_identifier_idx" }],
});
