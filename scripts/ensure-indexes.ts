import "dotenv/config";

import db, { client } from "../src/server/db";
import { ensureCollectionsAndIndexes } from "../src/server/db/indexes";

/**
 * Creates every collection (with its `$jsonSchema` validator) and every index.
 * Idempotent - safe to run on every deploy. Replaces `drizzle-kit migrate`.
 *
 * Usage: pnpm db:indexes
 */
async function main() {
  try {
    const results = await ensureCollectionsAndIndexes(db);

    for (const { collection, indexes } of results) {
      console.log(`- ${collection}: ${indexes.join(", ")}`);
    }

    console.log(`\nEnsured ${results.length} collections.`);
  } finally {
    await client.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
