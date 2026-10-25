import "dotenv/config";

import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import path from "node:path";
import {
  type AnyBulkWriteOperation,
  Decimal128,
  type Document,
  Long,
} from "mongodb";
import postgres from "postgres";
import db, { client } from "../src/server/db";
import type { CollectionDefinition } from "../src/server/db/helpers/mongo";
import { ensureCollectionsAndIndexes } from "../src/server/db/indexes";
import { collectionDefinitions } from "../src/server/db/schema";

/**
 * One-time copy of ALL data from the legacy Postgres (Supabase) database into
 * MongoDB. Zero data loss is the goal, so the script is defensive:
 *
 *   - The source is only read: everything runs inside ONE
 *     `REPEATABLE READ READ ONLY` transaction (consistent snapshot, no writes
 *     possible).
 *   - Tables and columns are discovered from information_schema, not assumed.
 *     Every `app_*` table and every column is copied - including tables and
 *     columns this codebase does not know about (they are reported).
 *   - Ids are kept verbatim (uuid -> string `_id`), so every reference,
 *     session token and bookmark value keeps working.
 *   - Pass 1 converts + validates every row against the collection validators
 *     and unique indexes BEFORE anything is written. Any problem aborts the
 *     run with nothing written.
 *   - Pass 2 upserts by `_id` (idempotent - re-run it for the final delta).
 *   - Pass 3 verifies: row counts, a per-row checksum of every document, and
 *     orphan checks on every former foreign key. Any failure exits non-zero.
 *
 * A JSON report is written to scripts/data/migration-report-<timestamp>.json.
 *
 * Env:
 *   LEGACY_POSTGRES_URL     source (falls back to DATABASE_URL)
 *   LEGACY_POSTGRES_SCHEMA  schema holding the app_* tables (default "public")
 *   MONGODB_URI / MONGODB_DB_NAME  target
 *
 * Usage:
 *   pnpm db:migrate:from-postgres --dry-run   # read + validate only
 *   pnpm db:migrate:from-postgres             # copy + verify
 *   pnpm db:migrate:from-postgres --prune     # also delete Mongo docs whose
 *                                             # source row no longer exists
 *                                             # (final cutover re-run)
 */

const args = process.argv.slice(2);
const DRY_RUN = args.includes("--dry-run");
const PRUNE = args.includes("--prune");
const BATCH_SIZE = 1000;
const MAX_LISTED = 50;
const TABLE_PREFIX = "app_";

/** Column -> field renames that are not plain snake_case -> camelCase. */
const FIELD_OVERRIDES: Record<string, Record<string, string>> = {
  app_photographer: { country: "locationCountry" },
};

/**
 * Tables without an `id` column get a deterministic `_id` derived from their
 * natural key (their Postgres unique constraint), so re-runs stay idempotent.
 */
const NATURAL_KEYS: Record<string, string[]> = {
  app_bookmark: ["user_id", "identifier", "value"],
};

/**
 * Column defaults for columns that may be absent from an older source schema
 * (e.g. a database created from this repo's migrations, which predate
 * `is_featured`). Applied only when the source has no such column - the
 * same value Postgres would have defaulted to.
 */
const MISSING_COLUMN_DEFAULTS: Record<string, Record<string, unknown>> = {
  app_photographer: { isFeatured: false },
};

/** Every former foreign key, for the orphan check. */
const REFERENCES = [
  { collection: "app_session", field: "userId", parent: "app_user" },
  { collection: "app_account", field: "userId", parent: "app_user" },
  { collection: "app_bookmark", field: "userId", parent: "app_user" },
  { collection: "app_notification", field: "userId", parent: "app_user" },
  { collection: "app_photographer", field: "userId", parent: "app_user" },
  {
    collection: "app_photographer_contact",
    field: "photographerId",
    parent: "app_photographer",
  },
  {
    collection: "app_photographer_speciality",
    field: "photographerId",
    parent: "app_photographer",
  },
  {
    collection: "app_photographer_speciality",
    field: "specialityId",
    parent: "app_speciality",
  },
  {
    collection: "app_photographer_upload",
    field: "photographerId",
    parent: "app_photographer",
  },
  {
    collection: "app_photographer_event",
    field: "photographerId",
    parent: "app_photographer",
  },
  {
    collection: "app_photographer_event",
    field: "viewerUserId",
    parent: "app_user",
  },
] as const;

/** Fields the app adds that never exist in the source (excluded from checksums). */
const INTERNAL_FIELDS = new Set(["_lock"]);

type Column = { name: string; field: string; udt: string; dataType: string };
type Table = {
  name: string;
  columns: Column[];
  definition?: CollectionDefinition;
};
type TableReport = {
  table: string;
  sourceRows: number;
  unknownColumns: string[];
  unhandledTypes: string[];
  subMillisecondTimestamps: Record<string, number>;
  validationErrors: string[];
  uniqueConflicts: string[];
  written?: { upserted: number; modified: number; matched: number };
  pruned?: number;
  verify?: {
    targetDocs: number;
    countMatches: boolean;
    missing: string[];
    extra: string[];
    mismatched: string[];
  };
};

// ---------------------------------------------------------------------------
// conversion

function toCamelCase(name: string) {
  return name.replace(/_([a-z0-9])/g, (_, char: string) => char.toUpperCase());
}

function fieldName(table: string, column: string) {
  if (column === "id") {
    return "_id";
  }

  return FIELD_OVERRIDES[table]?.[column] ?? toCamelCase(column);
}

function uuidFromHash(input: string) {
  const hex = createHash("sha256").update(input).digest("hex");

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `5${hex.slice(13, 16)}`,
    ((Number.parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16) +
      hex.slice(17, 20),
    hex.slice(20, 32),
  ].join("-");
}

const STRING_TYPES = new Set(["uuid", "text", "varchar", "bpchar", "citext"]);
const INT_TYPES = new Set(["int2", "int4"]);
const FLOAT_TYPES = new Set(["float4", "float8"]);
const DATE_TYPES = new Set(["timestamptz", "timestamp", "date"]);

function convertValue(
  value: unknown,
  column: Column,
  unhandled: Set<string>,
): unknown {
  if (value === null || value === undefined) {
    return null;
  }

  if (
    STRING_TYPES.has(column.udt) ||
    column.dataType === "USER-DEFINED" // enums
  ) {
    return String(value);
  }

  if (column.udt === "bool") {
    return Boolean(value);
  }

  if (INT_TYPES.has(column.udt) || FLOAT_TYPES.has(column.udt)) {
    return Number(value);
  }

  if (column.udt === "int8") {
    return Long.fromString(String(value));
  }

  if (column.udt === "numeric") {
    return Decimal128.fromString(String(value));
  }

  if (DATE_TYPES.has(column.udt)) {
    return value instanceof Date ? value : new Date(String(value));
  }

  if (column.udt === "json" || column.udt === "jsonb") {
    return value;
  }

  if (column.udt.startsWith("_") && Array.isArray(value)) {
    return value;
  }

  unhandled.add(`${column.name} (${column.udt})`);

  return value;
}

function convertRow(
  table: Table,
  row: Record<string, unknown>,
  unhandled: Set<string>,
): Document {
  const doc: Document = {};

  for (const column of table.columns) {
    doc[column.field] = convertValue(row[column.name], column, unhandled);
  }

  for (const [field, value] of Object.entries(
    MISSING_COLUMN_DEFAULTS[table.name] ?? {},
  )) {
    if (!(field in doc)) {
      doc[field] = value;
    }
  }

  if (!("_id" in doc)) {
    const keyColumns =
      NATURAL_KEYS[table.name] ?? table.columns.map((column) => column.name);

    // `_id` first, matching how MongoDB stores it, so re-runs are no-ops.
    return {
      _id: uuidFromHash(
        `${table.name}:${JSON.stringify(keyColumns.map((name) => row[name]))}`,
      ),
      ...doc,
    };
  }

  return doc;
}

// ---------------------------------------------------------------------------
// checksums

function canonical(value: unknown): unknown {
  if (value === null || value === undefined) {
    return null;
  }

  if (value instanceof Date) {
    return { $date: value.toISOString() };
  }

  if (value instanceof Long) {
    const asNumber = value.toNumber();

    return Number.isSafeInteger(asNumber)
      ? asNumber
      : { $long: value.toString() };
  }

  if (value instanceof Decimal128) {
    return { $decimal: value.toString() };
  }

  if (Array.isArray(value)) {
    return value.map(canonical);
  }

  if (typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .filter((key) => !INTERNAL_FIELDS.has(key))
        .sort()
        .map((key) => [
          key,
          canonical((value as Record<string, unknown>)[key]),
        ]),
    );
  }

  return value;
}

function checksum(doc: Document) {
  return createHash("sha256")
    .update(JSON.stringify(canonical(doc)))
    .digest("hex");
}

// ---------------------------------------------------------------------------
// validation (mirrors the collection `$jsonSchema` + unique indexes)

function matchesBsonType(value: unknown, type: string) {
  switch (type) {
    case "null":
      return value === null;
    case "string":
      return typeof value === "string";
    case "bool":
      return typeof value === "boolean";
    case "date":
      return value instanceof Date && !Number.isNaN(value.getTime());
    case "int":
      return (
        typeof value === "number" &&
        Number.isInteger(value) &&
        value >= -2147483648 &&
        value <= 2147483647
      );
    case "long":
      return (
        value instanceof Long ||
        (typeof value === "number" && Number.isInteger(value))
      );
    case "double":
      return typeof value === "number";
    default:
      return true;
  }
}

function validateDoc(definition: CollectionDefinition, doc: Document) {
  const schema = definition.validator.$jsonSchema as {
    required: string[];
    properties: Record<
      string,
      { bsonType: string | string[]; enum?: unknown[] }
    >;
  };
  const errors: string[] = [];

  for (const key of schema.required) {
    if (!(key in doc)) {
      errors.push(`missing required field "${key}"`);
    }
  }

  for (const [key, rule] of Object.entries(schema.properties)) {
    if (!(key in doc)) {
      continue;
    }

    const value = doc[key];
    const types = Array.isArray(rule.bsonType)
      ? rule.bsonType
      : [rule.bsonType];

    if (!types.some((type) => matchesBsonType(value, type))) {
      errors.push(
        `"${key}" has invalid type (${JSON.stringify(canonical(value))}, expected ${types.join("|")})`,
      );
    } else if (rule.enum && !rule.enum.includes(value)) {
      errors.push(
        `"${key}" value ${JSON.stringify(value)} is not one of the allowed values`,
      );
    }
  }

  return errors;
}

function createUniqueTracker(definition: CollectionDefinition | undefined) {
  const indexes = (definition?.indexes ?? []).filter((index) => index.unique);
  const seen = indexes.map(() => new Map<string, string>());

  return (doc: Document, conflicts: string[]) => {
    indexes.forEach((index, i) => {
      const partial = index.partialFilterExpression as
        | Record<string, { $type?: string }>
        | undefined;

      if (
        partial &&
        Object.entries(partial).some(
          ([key, rule]) =>
            rule.$type === "string" && typeof doc[key] !== "string",
        )
      ) {
        return;
      }

      const caseInsensitive = Boolean(index.collation);
      const key = JSON.stringify(
        Object.keys(index.key as Record<string, unknown>).map((field) => {
          const value = doc[field] ?? null;

          return caseInsensitive && typeof value === "string"
            ? value.toLowerCase()
            : value;
        }),
      );
      const existing = seen[i].get(key);

      if (existing !== undefined) {
        conflicts.push(
          `${index.name}: _id ${doc._id} duplicates _id ${existing} on ${key}`,
        );
      } else {
        seen[i].set(key, String(doc._id));
      }
    });

    // The case-insensitive email index does not trim; the old Postgres index
    // used lower(btrim(email)), so untrimmed emails must be fixed by hand.
    if (
      definition?.name === "app_photographer_contact" &&
      typeof doc.email === "string" &&
      doc.email !== doc.email.trim()
    ) {
      conflicts.push(`_id ${doc._id}: email has leading/trailing whitespace`);
    }
  };
}

// ---------------------------------------------------------------------------

function capped(list: string[]) {
  return list.length > MAX_LISTED
    ? [...list.slice(0, MAX_LISTED), `... and ${list.length - MAX_LISTED} more`]
    : list;
}

async function main() {
  const sourceUrl = process.env.LEGACY_POSTGRES_URL ?? process.env.DATABASE_URL;
  const sourceSchema = process.env.LEGACY_POSTGRES_SCHEMA ?? "public";

  if (!sourceUrl) {
    throw new Error("LEGACY_POSTGRES_URL (or DATABASE_URL) is required");
  }

  const startedAt = new Date();
  const sql = postgres(sourceUrl, { prepare: false, max: 1 });
  const definitionsByName = new Map<string, CollectionDefinition>(
    collectionDefinitions.map((definition) => [definition.name, definition]),
  );
  const report = {
    startedAt: startedAt.toISOString(),
    finishedAt: "",
    mode: DRY_RUN ? "dry-run" : PRUNE ? "copy+prune" : "copy",
    source: { schema: sourceSchema },
    target: { database: db.databaseName },
    skippedTables: [] as string[],
    collectionsWithoutSourceTable: [] as string[],
    unmappedTablesCopied: [] as string[],
    notes: [
      "BSON dates have millisecond precision; Postgres timestamptz has microsecond precision. Sub-millisecond parts (counted per column in subMillisecondTimestamps) are truncated.",
    ],
    tables: [] as TableReport[],
    orphans: [] as string[],
    ok: false,
  };

  console.log(
    `Source: Postgres schema "${sourceSchema}"  ->  Target: MongoDB "${db.databaseName}"`,
  );
  console.log(DRY_RUN ? "DRY RUN - nothing will be written.\n" : "");

  try {
    await sql.begin(
      "isolation level repeatable read read only",
      async (transaction) => {
        // postgres.js types drop the tagged-template call signature from
        // TransactionSql; it is callable at runtime.
        const tx = transaction as unknown as postgres.Sql;

        // --- discover -------------------------------------------------------
        const tableRows = await tx<
          { table_schema: string; table_name: string }[]
        >`
        select table_schema, table_name from information_schema.tables
        where table_type = 'BASE TABLE'
          and table_schema not in ('pg_catalog', 'information_schema')
          and (table_schema = ${sourceSchema} or table_schema = 'drizzle')
        order by table_schema, table_name
      `;
        const columnRows = await tx<
          {
            table_name: string;
            column_name: string;
            udt_name: string;
            data_type: string;
          }[]
        >`
        select table_name, column_name, udt_name, data_type
        from information_schema.columns
        where table_schema = ${sourceSchema}
        order by table_name, ordinal_position
      `;

        const sourceTables = tableRows
          .filter((row) => {
            const copy =
              row.table_schema === sourceSchema &&
              row.table_name.startsWith(TABLE_PREFIX);

            if (!copy) {
              report.skippedTables.push(
                `${row.table_schema}.${row.table_name}`,
              );
            }

            return copy;
          })
          .map((row) => row.table_name);

        // Known collections first (parent -> child), then any unknown tables.
        const orderedNames = [
          ...collectionDefinitions
            .map((definition) => definition.name)
            .filter((name) => sourceTables.includes(name)),
          ...sourceTables.filter((name) => !definitionsByName.has(name)),
        ];

        report.collectionsWithoutSourceTable = collectionDefinitions
          .map((definition) => definition.name)
          .filter((name) => !sourceTables.includes(name));
        report.unmappedTablesCopied = sourceTables.filter(
          (name) => !definitionsByName.has(name),
        );

        const tables: Table[] = orderedNames.map((name) => ({
          name,
          definition: definitionsByName.get(name),
          columns: columnRows
            .filter((column) => column.table_name === name)
            .map((column) => ({
              name: column.column_name,
              field: fieldName(name, column.column_name),
              udt: column.udt_name,
              dataType: column.data_type,
            })),
        }));

        const readRows = (table: Table) => {
          const hasId = table.columns.some((column) => column.name === "id");
          const query = hasId
            ? tx`select * from ${tx(sourceSchema)}.${tx(table.name)} order by id`
            : tx`select * from ${tx(sourceSchema)}.${tx(table.name)}`;

          return query.cursor(BATCH_SIZE);
        };

        // --- pass 1: convert + validate everything (no writes) --------------
        const sourceChecksums = new Map<string, Map<string, string>>();
        let problems = 0;

        for (const table of tables) {
          const tableReport: TableReport = {
            table: table.name,
            sourceRows: 0,
            unknownColumns: [],
            unhandledTypes: [],
            subMillisecondTimestamps: {},
            validationErrors: [],
            uniqueConflicts: [],
          };
          const unhandled = new Set<string>();
          const checksums = new Map<string, string>();
          const trackUnique = createUniqueTracker(table.definition);
          const knownFields = new Set(
            Object.keys(
              (
                table.definition?.validator.$jsonSchema as {
                  properties?: object;
                }
              )?.properties ?? {},
            ),
          );

          tableReport.unknownColumns = table.columns
            .filter(
              (column) => table.definition && !knownFields.has(column.field),
            )
            .map((column) => `${column.name} -> ${column.field}`);

          for await (const rows of readRows(table)) {
            for (const row of rows) {
              const doc = convertRow(table, row, unhandled);
              const id = String(doc._id);

              tableReport.sourceRows += 1;

              if (checksums.has(id)) {
                tableReport.uniqueConflicts.push(`duplicate _id ${id}`);
              }

              checksums.set(id, checksum(doc));

              if (table.definition) {
                for (const error of validateDoc(table.definition, doc)) {
                  tableReport.validationErrors.push(`_id ${id}: ${error}`);
                }
              }

              trackUnique(doc, tableReport.uniqueConflicts);
            }
          }

          for (const column of table.columns.filter(
            (c) => c.udt === "timestamptz" || c.udt === "timestamp",
          )) {
            const [{ count }] = await tx<{ count: number }[]>`
            select count(*)::int as count from ${tx(sourceSchema)}.${tx(table.name)}
            where ${tx(column.name)} is not null
              and (extract(microseconds from ${tx(column.name)})::bigint % 1000) <> 0
          `;

            if (count > 0) {
              tableReport.subMillisecondTimestamps[column.name] = count;
            }
          }

          tableReport.unhandledTypes = [...unhandled];
          problems +=
            tableReport.validationErrors.length +
            tableReport.uniqueConflicts.length +
            tableReport.unhandledTypes.length;
          sourceChecksums.set(table.name, checksums);
          report.tables.push(tableReport);

          console.log(
            `  read ${table.name.padEnd(30)} ${String(tableReport.sourceRows).padStart(7)} rows` +
              (tableReport.unknownColumns.length
                ? `  (extra columns kept: ${tableReport.unknownColumns.join(", ")})`
                : "") +
              (table.definition
                ? ""
                : "  (no schema in this repo - copied as-is)"),
          );
        }

        if (problems > 0) {
          console.error(
            `\n✗ ${problems} problem(s) found while validating the source. Nothing was written.`,
          );
          for (const table of report.tables) {
            for (const message of [
              ...capped(table.validationErrors),
              ...capped(table.uniqueConflicts),
              ...table.unhandledTypes.map(
                (type) => `unhandled column type: ${type}`,
              ),
            ]) {
              console.error(`  ${table.table}: ${message}`);
            }
          }
          return;
        }

        console.log("\n✓ Source validated - every row converts cleanly.");

        if (DRY_RUN) {
          report.ok = true;
          return;
        }

        // --- pass 2: write ----------------------------------------------------
        await ensureCollectionsAndIndexes(db);

        for (const table of tables) {
          const tableReport = report.tables.find((t) => t.table === table.name);

          if (!tableReport) {
            continue;
          }

          const written = { upserted: 0, modified: 0, matched: 0 };
          const collection = db.collection(table.name);
          const unhandled = new Set<string>();

          for await (const rows of readRows(table)) {
            const operations: AnyBulkWriteOperation<Document>[] = rows.map(
              (row: Record<string, unknown>) => {
                const doc = convertRow(table, row, unhandled);

                return {
                  replaceOne: {
                    filter: { _id: doc._id },
                    replacement: doc,
                    upsert: true,
                  },
                };
              },
            );

            if (operations.length === 0) {
              continue;
            }

            const result = await collection.bulkWrite(operations, {
              ordered: true,
            });

            written.upserted += result.upsertedCount;
            written.modified += result.modifiedCount;
            written.matched += result.matchedCount;
          }

          tableReport.written = written;

          if (PRUNE) {
            const sourceIds = new Set(sourceChecksums.get(table.name)?.keys());
            const targetIds = (await collection.distinct("_id")) as unknown[];
            const staleIds = targetIds.filter(
              (id) => !sourceIds.has(String(id)),
            );

            if (staleIds.length > 0) {
              const result = await collection.deleteMany({
                _id: { $in: staleIds },
              } as Document);
              tableReport.pruned = result.deletedCount;
            } else {
              tableReport.pruned = 0;
            }
          }

          console.log(
            `  wrote ${table.name.padEnd(29)} inserted ${written.upserted}, updated ${written.modified}, unchanged ${written.matched - written.modified}` +
              (PRUNE ? `, pruned ${tableReport.pruned}` : ""),
          );
        }

        // --- pass 3: verify -----------------------------------------------------
        let failures = 0;

        for (const table of tables) {
          const tableReport = report.tables.find((t) => t.table === table.name);
          const expected = sourceChecksums.get(table.name);

          if (!tableReport || !expected) {
            continue;
          }

          const missing = new Set(expected.keys());
          const extra: string[] = [];
          const mismatched: string[] = [];
          let targetDocs = 0;

          for await (const doc of db.collection(table.name).find({})) {
            const id = String(doc._id);
            const expectedChecksum = expected.get(id);

            targetDocs += 1;

            if (expectedChecksum === undefined) {
              extra.push(id);
              continue;
            }

            missing.delete(id);

            if (checksum(doc) !== expectedChecksum) {
              mismatched.push(id);
            }
          }

          const countMatches = targetDocs === tableReport.sourceRows;

          tableReport.verify = {
            targetDocs,
            countMatches,
            missing: capped([...missing]),
            extra: capped(extra),
            mismatched: capped(mismatched),
          };

          const ok =
            countMatches &&
            missing.size === 0 &&
            extra.length === 0 &&
            mismatched.length === 0;

          if (!ok) {
            failures += 1;
          }

          console.log(
            `  ${ok ? "✓" : "✗"} ${table.name.padEnd(30)} source ${tableReport.sourceRows}, mongo ${targetDocs}` +
              (missing.size ? `, missing ${missing.size}` : "") +
              (extra.length ? `, extra ${extra.length}` : "") +
              (mismatched.length ? `, mismatched ${mismatched.length}` : ""),
          );
        }

        for (const reference of REFERENCES) {
          const parentIds = new Set(
            (
              (await db
                .collection(reference.parent)
                .distinct("_id")) as unknown[]
            ).map(String),
          );
          const childValues = (await db
            .collection(reference.collection)
            .distinct(reference.field)) as unknown[];
          const orphans = childValues.filter(
            (value) => value !== null && !parentIds.has(String(value)),
          );

          if (orphans.length > 0) {
            failures += 1;
            report.orphans.push(
              `${reference.collection}.${reference.field} -> ${reference.parent}: ${orphans.length} orphan value(s): ${capped(orphans.map(String)).join(", ")}`,
            );
          }
        }

        for (const orphan of report.orphans) {
          console.log(`  ✗ orphan ${orphan}`);
        }

        if (report.orphans.length === 0) {
          console.log("  ✓ no orphaned references");
        }

        report.ok = failures === 0;
      },
    );
  } finally {
    await sql.end();
    await client.close();

    report.finishedAt = new Date().toISOString();

    const reportPath = path.join(
      "scripts",
      "data",
      `migration-report-${startedAt.toISOString().replace(/[:.]/g, "-")}.json`,
    );

    writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
    console.log(`\nReport: ${reportPath}`);

    if (report.skippedTables.length > 0) {
      console.log(
        `Not copied (not app data): ${report.skippedTables.join(", ")}`,
      );
    }

    if (report.collectionsWithoutSourceTable.length > 0) {
      console.log(
        `No source table for: ${report.collectionsWithoutSourceTable.join(", ")}`,
      );
    }
  }

  if (!report.ok) {
    console.error("\n✗ Migration did NOT pass. See the report above.");
    process.exitCode = 1;
    return;
  }

  console.log(
    DRY_RUN
      ? "\n✓ Dry run passed. Run without --dry-run to copy."
      : "\n✓ Migration complete and verified: every row is in MongoDB, unchanged.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
