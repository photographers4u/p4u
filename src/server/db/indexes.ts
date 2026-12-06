import type { Db } from "mongodb";
import { collectionDefinitions } from "@/server/db/schema";

/**
 * Creates every collection with its `$jsonSchema` validator and builds every
 * index (unique constraints + secondary indexes). Idempotent: existing
 * collections get their validator refreshed via `collMod`, and `createIndexes`
 * is a no-op for indexes that already exist with the same definition.
 *
 * This replaces `drizzle-kit migrate`.
 */
export async function ensureCollectionsAndIndexes(db: Db) {
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (collection) => collection.name,
    ),
  );
  const results: { collection: string; indexes: string[] }[] = [];

  for (const definition of collectionDefinitions) {
    const validatorOptions = {
      validator: definition.validator,
      validationLevel: "moderate",
      validationAction: "error",
    } as const;

    if (existing.has(definition.name)) {
      await db.command({ collMod: definition.name, ...validatorOptions });
    } else {
      await db.createCollection(definition.name, validatorOptions);
    }

    const { dropIndexes = [] } = definition as { dropIndexes?: string[] };

    if (dropIndexes.length > 0) {
      const existingIndexes = new Set(
        (await db.collection(definition.name).indexes()).map(
          (index) => index.name,
        ),
      );

      for (const indexName of dropIndexes) {
        if (existingIndexes.has(indexName)) {
          await db.collection(definition.name).dropIndex(indexName);
        }
      }
    }

    // createIndexes refuses an empty list (e.g. platform_counter).
    const indexes =
      definition.indexes.length > 0
        ? await db.collection(definition.name).createIndexes(definition.indexes)
        : [];

    results.push({ collection: definition.name, indexes });
  }

  return results;
}
