import "server-only";

import { existsSync } from "node:fs";
import path from "node:path";
import maxmind, { type CityResponse, type Reader } from "maxmind";
import { siteConfig } from "@/config/site";
import { normaliseIndianState } from "@/lib/analytics/india-states";
import type { SiteGeo, SiteLocality } from "@/server/db/schema";

/**
 * IP location, in order of preference:
 * 1. Vercel's `x-vercel-ip-*` headers (when hosted on Vercel).
 * 2. Cloudflare's `cf-ip*` headers (when "Add visitor location headers" is on).
 * 3. The DB-IP Lite city database on disk (`pnpm geoip:update`), looked up
 *    locally so visitor IPs never leave the server.
 *
 * Only the result is stored, never the IP address.
 */

const DEFAULT_GEOIP_PATH = path.join(
  process.cwd(),
  ".geoip",
  "dbip-city-lite.mmdb",
);

let readerPromise: Promise<Reader<CityResponse> | null> | null = null;

export function hasGeoDatabase() {
  return existsSync(process.env.GEOIP_DB_PATH || DEFAULT_GEOIP_PATH);
}

/**
 * Last resort when the IP can't be located: India has a time zone of its
 * own, so the country (never the city) can still be told.
 */
export function geoFromTimezone(timezone: string | null): SiteGeo | null {
  if (timezone !== "Asia/Kolkata" && timezone !== "Asia/Calcutta") return null;
  return {
    countryCode: "IN",
    country: "India",
    region: null,
    city: null,
    latitude: null,
    longitude: null,
    source: "timezone",
  };
}

function getReader() {
  if (!readerPromise) {
    const dbPath = process.env.GEOIP_DB_PATH || DEFAULT_GEOIP_PATH;
    readerPromise = existsSync(dbPath)
      ? maxmind.open<CityResponse>(dbPath).catch((error) => {
          console.error("[analytics] could not open GeoIP database", error);
          return null;
        })
      : Promise.resolve(null).then(() => {
          console.warn(
            `[analytics] no GeoIP database at ${dbPath}; run \`pnpm geoip:update\`. Visits are recorded without a location.`,
          );
          return null;
        });
  }
  return readerPromise;
}

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

function countryName(code: string | null) {
  if (!code || code.length !== 2) return null;
  try {
    return regionNames.of(code.toUpperCase()) ?? null;
  } catch {
    return null;
  }
}

function header(headers: Headers, name: string) {
  const value = headers.get(name)?.trim();
  if (!value) return null;
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function toNumber(value: string | null) {
  if (!value) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

/** First public client IP from the usual proxy headers. */
export function getClientIp(headers: Headers): string | null {
  // Development only: pretend to be a given IP to test the lookup locally.
  if (process.env.NODE_ENV !== "production" && process.env.ANALYTICS_DEV_IP) {
    return process.env.ANALYTICS_DEV_IP;
  }

  const candidates = [
    headers.get("cf-connecting-ip"),
    headers.get("x-real-ip"),
    ...(headers.get("x-forwarded-for")?.split(",") ?? []),
  ];

  for (const candidate of candidates) {
    const ip = candidate?.trim().replace(/^::ffff:/, "");
    if (ip && maxmind.validate(ip) && !isPrivateIp(ip)) return ip;
  }
  return null;
}

function isPrivateIp(ip: string) {
  return (
    /^(10\.|127\.|192\.168\.|169\.254\.|0\.)/.test(ip) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) ||
    ip === "::1" ||
    /^f[cd][0-9a-f]{2}:/i.test(ip) ||
    /^fe80:/i.test(ip)
  );
}

export async function resolveIpGeo(headers: Headers): Promise<SiteGeo | null> {
  const geo = await lookupIpGeo(headers);
  if (geo?.countryCode?.toUpperCase() === "IN") {
    geo.region = normaliseIndianState(geo.region);
  }
  return geo;
}

async function lookupIpGeo(headers: Headers): Promise<SiteGeo | null> {
  const vercelCountry = header(headers, "x-vercel-ip-country");
  if (vercelCountry) {
    return {
      countryCode: vercelCountry,
      country: countryName(vercelCountry),
      region: header(headers, "x-vercel-ip-country-region"),
      city: header(headers, "x-vercel-ip-city"),
      latitude: toNumber(header(headers, "x-vercel-ip-latitude")),
      longitude: toNumber(header(headers, "x-vercel-ip-longitude")),
      source: "vercel",
    };
  }

  const cfCountry = header(headers, "cf-ipcountry");
  const cfCity = header(headers, "cf-ipcity");
  if (cfCountry && cfCity) {
    return {
      countryCode: cfCountry,
      country: countryName(cfCountry),
      region: header(headers, "cf-region"),
      city: cfCity,
      latitude: toNumber(header(headers, "cf-iplatitude")),
      longitude: toNumber(header(headers, "cf-iplongitude")),
      source: "cloudflare",
    };
  }

  const ip = getClientIp(headers);
  if (!ip) return null;

  const reader = await getReader();
  const result = reader?.get(ip);
  if (!result) return null;

  const countryCode = result.country?.iso_code ?? null;
  return {
    countryCode,
    country: result.country?.names?.en ?? countryName(countryCode),
    region: result.subdivisions?.[0]?.names?.en ?? null,
    city: result.city?.names?.en ?? null,
    latitude: result.location?.latitude ?? null,
    longitude: result.location?.longitude ?? null,
    source: "dbip",
  };
}

// ---------------------------------------------------------------------------
// Precise location (only after the visitor allows browser location)
// ---------------------------------------------------------------------------

/** Two decimals: about 1.1 km. Precise enough for a locality, not a home. */
export function roundCoordinate(value: number) {
  return Math.round(value * 100) / 100;
}

type NominatimAddress = Partial<
  Record<
    | "suburb"
    | "neighbourhood"
    | "quarter"
    | "residential"
    | "village"
    | "hamlet"
    | "town"
    | "city"
    | "city_district"
    | "county"
    | "state_district"
    | "state"
    | "postcode",
    string
  >
>;

const localityCache = new Map<
  string,
  Omit<SiteLocality, "accuracyMeters" | "capturedAt">
>();
const LOCALITY_CACHE_LIMIT = 2000;

/**
 * Locality name for rounded coordinates, via OpenStreetMap Nominatim (only
 * the rounded point is sent). Cached in memory; Nominatim allows about one
 * request a second, which is plenty for opt-in lookups.
 */
export async function reverseGeocode(
  latitude: number,
  longitude: number,
): Promise<Omit<SiteLocality, "accuracyMeters" | "capturedAt">> {
  const lat = roundCoordinate(latitude);
  const lng = roundCoordinate(longitude);
  const key = `${lat},${lng}`;
  const cached = localityCache.get(key);
  if (cached) return cached;

  const fallback = {
    locality: null,
    district: null,
    city: null,
    region: null,
    postcode: null,
    latitude: lat,
    longitude: lng,
  };

  try {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.search = new URLSearchParams({
      format: "jsonv2",
      lat: String(lat),
      lon: String(lng),
      zoom: "16",
      addressdetails: "1",
    }).toString();

    const response = await fetch(url, {
      headers: {
        "User-Agent": `${siteConfig.name} analytics (${siteConfig.url})`,
        "Accept-Language": "en",
      },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return fallback;

    const { address = {} } = (await response.json()) as {
      address?: NominatimAddress;
    };
    const result = {
      locality:
        address.suburb ??
        address.neighbourhood ??
        address.quarter ??
        address.residential ??
        address.village ??
        address.hamlet ??
        null,
      district:
        address.city_district ??
        address.state_district ??
        address.county ??
        null,
      city: address.city ?? address.town ?? address.village ?? null,
      region: normaliseIndianState(address.state ?? null),
      postcode: address.postcode ?? null,
      latitude: lat,
      longitude: lng,
    };

    if (localityCache.size >= LOCALITY_CACHE_LIMIT) {
      const oldest = localityCache.keys().next().value;
      if (oldest) localityCache.delete(oldest);
    }
    localityCache.set(key, result);
    return result;
  } catch (error) {
    console.error("[analytics] reverse geocoding failed", error);
    return fallback;
  }
}
