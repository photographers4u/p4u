import "server-only";

import { revalidateTag, unstable_cache } from "next/cache";

/** Every cached admin metric carries this tag; one call clears them all. */
export const ADMIN_METRICS_TAG = "admin-metrics";

/**
 * Metrics change slowly and every number on these pages comes from
 * whole-collection aggregations, so a few minutes of staleness is a fair
 * trade. Staff actions clear the cache at once (see invalidateAdminMetrics).
 */
const ADMIN_METRICS_TTL_SECONDS = 300;

const DATE_MARKER = "$date";

function serialize(value: unknown) {
  return JSON.stringify(value, function replacer(key, current) {
    const raw = (this as Record<string, unknown>)[key];
    if (raw instanceof Date) return { [DATE_MARKER]: raw.toISOString() };
    if (raw instanceof Map || raw instanceof Set) {
      throw new Error(
        `Admin metrics cache cannot store a ${raw.constructor.name} (at "${key}"); return arrays or plain objects.`,
      );
    }
    return current;
  });
}

function deserialize<T>(text: string): T {
  return JSON.parse(text, (_key, current) =>
    current &&
    typeof current === "object" &&
    Object.keys(current).length === 1 &&
    typeof current[DATE_MARKER] === "string"
      ? new Date(current[DATE_MARKER])
      : current,
  ) as T;
}

/**
 * Wraps an admin metrics loader in Next's data cache. `unstable_cache` stores
 * JSON, so Dates are encoded and revived here; arguments become part of the
 * cache key.
 */
export function cacheAdminMetrics<TArgs extends unknown[], TResult>(
  key: string,
  loader: (...args: TArgs) => Promise<TResult>,
) {
  const cached = unstable_cache(
    async (...args: TArgs) => serialize(await loader(...args)),
    ["admin-metrics", key],
    { revalidate: ADMIN_METRICS_TTL_SECONDS, tags: [ADMIN_METRICS_TAG] },
  );

  return async (...args: TArgs): Promise<TResult> =>
    deserialize<TResult>(await cached(...args));
}

/** Call after any staff action that changes what the dashboards count. */
export function invalidateAdminMetrics() {
  try {
    revalidateTag(ADMIN_METRICS_TAG, "max");
  } catch (error) {
    console.error("Failed to invalidate admin metrics cache", error);
  }
}
