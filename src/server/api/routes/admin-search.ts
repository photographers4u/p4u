import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { adminSearchRateLimit } from "@/server/api/lib/rate-limit";
import {
  type ApiAuthEnv,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { getAdminUserOrResponse } from "@/server/api/lib/review-workflow";
import { adminSearchDal } from "@/server/db/dal/admin-search";

const searchQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
  /** "users": only accounts, more of them (the notification user picker). */
  scope: z.enum(["all", "users"]).default("all"),
});

export const adminSearchRouter = new Hono<ApiAuthEnv>().get(
  "/",
  requireAuth,
  adminSearchRateLimit,
  zValidator("query", searchQuerySchema),
  async (c) => {
    const adminUserResult = getAdminUserOrResponse(c, "photographer.view");

    if (!adminUserResult.ok) {
      return adminUserResult.response;
    }

    const { q, scope } = c.req.valid("query");
    const [photographers, users] = await Promise.all([
      scope === "users" ? [] : adminSearchDal.photographers(q, 6),
      adminSearchDal.users(q, scope === "users" ? 8 : 4),
    ]);

    return c.json({ photographers, users }, 200);
  },
);
