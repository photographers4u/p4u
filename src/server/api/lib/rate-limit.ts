import "server-only";

import { Redis } from "@upstash/redis";
import { createMiddleware } from "hono/factory";
import { env } from "@/lib/env";
import type { ApiAuthEnv } from "./require-auth-middleware";

// Shared across server instances when Redis is configured; otherwise each
// instance counts on its own, which still stops a runaway script or loop.
const redis =
  env.UPSTASH_REDIS_REST_TOKEN && env.UPSTASH_REDIS_REST_URL
    ? new Redis({
        token: env.UPSTASH_REDIS_REST_TOKEN,
        url: env.UPSTASH_REDIS_REST_URL,
      })
    : null;

const memoryCounts = new Map<string, { count: number; expiresAt: number }>();

async function increment(key: string, windowSeconds: number) {
  if (redis) {
    try {
      const count = await redis.incr(key);
      if (count === 1) await redis.expire(key, windowSeconds);
      return count;
    } catch (error) {
      console.error(
        "[rate-limit] Redis unavailable, counting in memory",
        error,
      );
    }
  }

  const now = Date.now();
  if (memoryCounts.size > 10_000) {
    for (const [entryKey, entry] of memoryCounts) {
      if (entry.expiresAt <= now) memoryCounts.delete(entryKey);
    }
  }
  const entry = memoryCounts.get(key);
  if (!entry || entry.expiresAt <= now) {
    memoryCounts.set(key, { count: 1, expiresAt: now + windowSeconds * 1000 });
    return 1;
  }
  entry.count += 1;
  return entry.count;
}

/**
 * Fixed-window limit per signed-in user (per IP when signed out). Requests
 * over the limit get 429 with Retry-After, before any work is done.
 */
export function rateLimit({
  name,
  limit,
  windowSeconds,
}: {
  name: string;
  limit: number;
  windowSeconds: number;
}) {
  return createMiddleware<ApiAuthEnv>(async (c, next) => {
    const identity =
      c.get("user")?.id ??
      c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ??
      "anonymous";
    const window = Math.floor(Date.now() / (windowSeconds * 1000));
    const count = await increment(
      `rate-limit:${name}:${identity}:${window}`,
      windowSeconds,
    );

    if (count > limit) {
      const retryAfter =
        (window + 1) * windowSeconds - Math.floor(Date.now() / 1000);
      c.header("Retry-After", String(Math.max(1, retryAfter)));
      return c.json(
        { message: "Too many requests. Wait a moment and try again." },
        429,
      );
    }

    await next();
  });
}

/** Admin panel defaults: generous for people, tight for scripts. */
export const adminMutationRateLimit = rateLimit({
  name: "admin-mutation",
  limit: 120,
  windowSeconds: 60,
});

export const adminSearchRateLimit = rateLimit({
  name: "admin-search",
  limit: 90,
  windowSeconds: 60,
});
