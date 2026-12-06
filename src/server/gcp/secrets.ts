import "server-only";

import { env } from "@/lib/env";
import { gcpAccessToken } from "./access-token";

/**
 * Reads secrets from GCP Secret Manager (project GCP_SECRETS_PROJECT) so
 * keys like Cashfree's live in one place instead of the Hostinger env.
 * Values are cached in memory for 10 minutes; if Google can't be reached
 * the last good value keeps serving. Never log a value.
 */

const TTL_MS = 10 * 60_000;
const MISS_TTL_MS = 60_000;
const SCOPE = "https://www.googleapis.com/auth/cloud-platform";

const cache = new Map<string, { value: string | null; at: number }>();
let lastError: { message: string; at: Date } | null = null;

/** Why the last read failed (shown to admins), or null. Never a value. */
export function lastSecretError() {
  return lastError;
}
const inflight = new Map<string, Promise<string | null>>();

export function secretsConfigured() {
  return Boolean(env.GCP_SECRETS_PROJECT && env.GCP_SA_KEY_B64);
}

/** Admin-facing status of the secret source. */
export function secretSourceStatus() {
  return {
    configured: secretsConfigured(),
    project: env.GCP_SECRETS_PROJECT ?? null,
    hasServiceAccount: Boolean(env.GCP_SA_KEY_B64),
    lastError: lastError?.message ?? null,
  };
}

/** Swappable so tests can serve secrets without calling Google. */
export const secretSource = {
  async fetch(name: string): Promise<string | null> {
    const token = await gcpAccessToken(SCOPE);
    const response = await fetch(
      `https://secretmanager.googleapis.com/v1/projects/${env.GCP_SECRETS_PROJECT}/secrets/${encodeURIComponent(name)}/versions/latest:access`,
      {
        headers: { authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (response.status === 404) return null;
    if (!response.ok) {
      throw new Error(`Secret Manager answered ${response.status} for ${name}`);
    }
    const json = (await response.json()) as { payload?: { data?: string } };
    const data = json.payload?.data;
    return data ? Buffer.from(data, "base64").toString("utf8").trim() : null;
  },
};

/** The latest version of a secret, or null when it doesn't exist. */
export async function getSecret(name: string): Promise<string | null> {
  if (!secretsConfigured()) return null;
  const hit = cache.get(name);
  const ttl = hit?.value ? TTL_MS : MISS_TTL_MS;
  if (hit && Date.now() - hit.at < ttl) return hit.value;

  const pending = inflight.get(name);
  if (pending) return pending;
  const load = secretSource
    .fetch(name)
    .then((value) => {
      cache.set(name, { value, at: Date.now() });
      if (value === null) {
        lastError = { message: `Secret ${name} not found`, at: new Date() };
      }
      return value;
    })
    .catch((error) => {
      const message = (error as Error).message;
      lastError = { message, at: new Date() };
      console.error("[secrets] read failed:", message);
      // Keep serving the last good value while Google is unreachable.
      return hit?.value ?? null;
    })
    .finally(() => inflight.delete(name));
  inflight.set(name, load);
  return load;
}

/** Drops cached values (after rotating a secret, and in tests). */
export function clearSecretCache() {
  cache.clear();
  lastError = null;
}
