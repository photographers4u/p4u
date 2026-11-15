import type { Document, IndexDescription, MongoServerError } from "mongodb";

/**
 * Collection definition - the MongoDB counterpart of a Drizzle table: name,
 * `$jsonSchema` validator (NOT NULL / enum constraints) and indexes (unique
 * constraints + secondary indexes).
 */
export type CollectionDefinition = {
  name: string;
  validator: Document;
  indexes: IndexDescription[];
};

type BsonType = "string" | "bool" | "date" | "int" | "long" | "double";

export function field(bsonType: BsonType | BsonType[], extra: Document = {}) {
  return { bsonType, ...extra };
}

export function nullableField(
  bsonType: BsonType | BsonType[],
  extra: Document = {},
) {
  const types = Array.isArray(bsonType) ? bsonType : [bsonType];

  return { bsonType: [...types, "null"], ...extra };
}

export function enumField(values: readonly string[]) {
  return { bsonType: "string", enum: [...values] };
}

export function nullableEnumField(values: readonly string[]) {
  return { bsonType: ["string", "null"], enum: [...values, null] };
}

export const intField = () => field(["int", "long"]);

export function jsonSchema(
  required: string[],
  properties: Record<string, Document>,
): Document {
  return {
    $jsonSchema: {
      bsonType: "object",
      required: ["_id", ...required],
      properties: {
        _id: field("string"),
        ...properties,
      },
    },
  };
}

/**
 * Internal fields that never leave the DAL (`_lock` is the row-lock counter
 * bumped by `lockDocument`).
 */
const INTERNAL_FIELDS = ["_lock"] as const;

/** Record shape the app consumes for a stored document. */
export type RecordOf<TDoc> = Omit<
  TDoc,
  "_id" | (typeof INTERNAL_FIELDS)[number]
> & { id: string };

/**
 * Maps a stored document to the record shape the rest of the app consumes:
 * `_id` becomes `id` and internal fields are dropped.
 */
export function toRecord<TDoc extends { _id: string }>(
  doc: TDoc,
): RecordOf<TDoc> {
  const { _id, ...rest } = doc as TDoc & Record<string, unknown>;

  for (const key of INTERNAL_FIELDS) {
    delete rest[key];
  }

  return { id: _id, ...rest } as unknown as RecordOf<TDoc>;
}

export function toRecordOrNull<TDoc extends { _id: string }>(
  doc: TDoc | null | undefined,
) {
  return doc ? toRecord(doc) : null;
}

/** Escapes a user string for use inside a `$regex` (the `ilike %x%` port). */
export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Duplicate key error - the MongoDB equivalent of Postgres `23505`. */
export function isDuplicateKeyError(error: unknown): error is MongoServerError {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
}

/**
 * Case-insensitive collation used by the contact email unique index and
 * lookups (replaces the `lower(btrim(email))` expression index).
 */
export const caseInsensitiveCollation = {
  locale: "en",
  strength: 2,
} as const;

/**
 * Drops `undefined` keys. Drizzle ignored `undefined` in `.set()`/`.values()`
 * (falling back to the column default), whereas the MongoDB driver would
 * store them as `null`, so every write goes through this first.
 */
export function definedFields<T extends Record<string, unknown>>(data: T) {
  return Object.fromEntries(
    Object.entries(data).filter(([, value]) => value !== undefined),
  ) as { [K in keyof T]: Exclude<T[K], undefined> };
}

/**
 * Collation for text ordering - the ICU equivalent of the `en_US.UTF-8`
 * collation Postgres sorted `ORDER BY name` with (MongoDB's default is
 * binary). ICU and glibc agree except where names differ only by trailing
 * emoji/symbols, which can swap adjacent results.
 */
export const textSortCollation = { locale: "en" } as const;

/** Declares a collection; keeps the literal name for `COLLECTIONS`. */
export function defineCollection<const TName extends string>(definition: {
  name: TName;
  validator: Document;
  indexes: IndexDescription[];
  /** Obsolete index names to drop (e.g. ones replaced by a new definition). */
  dropIndexes?: string[];
}) {
  return definition;
}
