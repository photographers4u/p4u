import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import type { ApiAuthEnv } from "@/server/api/lib/require-auth-middleware";
import {
  forgetSiteVisitor,
  recordSiteAnalytics,
  recordSiteLocation,
} from "@/server/services/site-analytics";
import {
  siteAnalyticsCollectSchema,
  siteAnalyticsForgetSchema,
  siteAnalyticsLocationSchema,
} from "@/zod/schema/site-analytics";

/**
 * First-party website analytics. Collecting never fails loudly: a broken
 * analytics write must not show up as an error for the visitor.
 */
export const siteAnalyticsRouter = new Hono<ApiAuthEnv>()
  .post(
    "/collect",
    zValidator("json", siteAnalyticsCollectSchema),
    async (c) => {
      try {
        await recordSiteAnalytics(c.req.valid("json"), {
          headers: c.req.raw.headers,
          userId: c.get("user")?.id ?? null,
        });
      } catch (error) {
        console.error("[analytics] collect failed", error);
      }
      return c.body(null, 204);
    },
  )
  .post(
    "/location",
    zValidator("json", siteAnalyticsLocationSchema),
    async (c) => {
      try {
        const place = await recordSiteLocation(c.req.valid("json"));
        return c.json(place, 200);
      } catch (error) {
        console.error("[analytics] location failed", error);
        return c.json({ locality: null, city: null, region: null }, 200);
      }
    },
  )
  .post("/forget", zValidator("json", siteAnalyticsForgetSchema), async (c) => {
    try {
      await forgetSiteVisitor(c.req.valid("json").visitorId);
      return c.body(null, 204);
    } catch (error) {
      console.error("[analytics] forget failed", error);
      return c.json({ message: "Could not erase analytics data" }, 500);
    }
  });
