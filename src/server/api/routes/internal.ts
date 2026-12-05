import { timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { env } from "@/lib/env";
import type { ApiAuthEnv } from "@/server/api/lib/require-auth-middleware";
import { CRON_JOBS, type CronJob } from "@/server/services/studio-jobs";

function validSecret(given: string | undefined) {
  if (!env.CRON_SECRET || !given) return false;
  const expected = Buffer.from(env.CRON_SECRET);
  const actual = Buffer.from(given);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * Endpoints called by Cloud Scheduler, not by people. Every request must
 * carry the shared secret in `x-cron-secret`.
 */
export const internalRouter = new Hono<ApiAuthEnv>().post(
  "/cron/:job",
  async (c) => {
    if (!validSecret(c.req.header("x-cron-secret"))) {
      return c.json({ message: "Unauthorized" }, 401);
    }
    const job = c.req.param("job");
    if (!(job in CRON_JOBS)) return c.json({ message: "Unknown job" }, 404);

    const started = Date.now();
    try {
      const result = await CRON_JOBS[job as CronJob]();
      console.info(`[cron] ${job}`, result, `${Date.now() - started}ms`);
      return c.json({ job, ...result }, 200);
    } catch (error) {
      console.error(`[cron] ${job} failed`, error);
      // 500 lets Cloud Scheduler retry; jobs are idempotent per period.
      return c.json({ message: "Job failed" }, 500);
    }
  },
);
