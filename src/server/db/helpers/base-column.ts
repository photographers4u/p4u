/**
 * Shared document fields - the MongoDB counterpart of the old Drizzle column
 * helpers. Defaults that Postgres applied (`defaultRandom()`, `defaultNow()`)
 * are applied by the DAL `create()` functions through these helpers.
 */

export function newId() {
  return crypto.randomUUID();
}

export type PrimaryKeyFields = {
  _id: string;
};

export type TimestampFields = {
  createdAt: Date;
  updatedAt: Date;
};

export function primaryKeyFields(): PrimaryKeyFields {
  return {
    _id: newId(),
  };
}

export function timestampFields(now = new Date()): TimestampFields {
  return {
    createdAt: now,
    updatedAt: now,
  };
}

export const reviewStatusValues = [
  "pending",
  "approved",
  "rejected",
  "on_hold",
] as const;

/**
 * Moderation / review fields.
 *
 * Spread into any document that goes through a moderation flow.
 */
export type ReviewFields = {
  status: (typeof reviewStatusValues)[number] | null;
  rejectionReason: string | null;
  reviewedBy: string | null;
  reviewedAt: Date | null;
};

export function reviewFieldDefaults(): ReviewFields {
  return {
    status: "pending",
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
  };
}
