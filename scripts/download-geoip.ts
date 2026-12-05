/**
 * Downloads the free DB-IP "IP to City Lite" database used to locate website
 * visitors by IP (city level) without sending their IPs anywhere.
 *
 *   pnpm geoip:update
 *
 * Saves to .geoip/dbip-city-lite.mmdb (or GEOIP_DB_PATH). DB-IP publishes a
 * new edition every month; re-run monthly (e.g. from cron) to stay accurate.
 * Licence: CC BY 4.0, attribution on the cookie policy page.
 */
import { createWriteStream, mkdirSync, renameSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream } from "node:stream/web";
import { createGunzip } from "node:zlib";

const target =
  process.env.GEOIP_DB_PATH ||
  path.join(process.cwd(), ".geoip", "dbip-city-lite.mmdb");

function edition(monthsAgo: number) {
  const date = new Date();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - monthsAgo);
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

async function main() {
  mkdirSync(path.dirname(target), { recursive: true });

  // The new month's file appears a day or two into the month.
  for (const monthsAgo of [0, 1, 2]) {
    const url = `https://download.db-ip.com/free/dbip-city-lite-${edition(monthsAgo)}.mmdb.gz`;
    const response = await fetch(url);
    if (!response.ok || !response.body) {
      console.log(`Not available yet: ${url} (${response.status})`);
      continue;
    }

    const temporary = `${target}.download`;
    await pipeline(
      Readable.fromWeb(response.body as ReadableStream<Uint8Array>),
      createGunzip(),
      createWriteStream(temporary),
    );
    renameSync(temporary, target);
    console.log(`Saved ${url} to ${target}`);
    return;
  }

  throw new Error("Could not download a DB-IP City Lite edition");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
