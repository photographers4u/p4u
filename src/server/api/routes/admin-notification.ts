import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { getValidationMessage } from "@/lib/api-error";
import { adminMutationRateLimit } from "@/server/api/lib/rate-limit";
import {
  type ApiAuthEnv,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { getAdminUserOrResponse } from "@/server/api/lib/review-workflow";
import { mapError } from "@/server/api/lib/route-helpers";
import {
  cancelAdminBroadcast,
  createAdminBroadcast,
  listAdminBroadcasts,
} from "@/server/services/admin-broadcast";
import {
  adminBroadcastIdParamsSchema,
  createAdminBroadcastSchema,
  listAdminBroadcastsQuerySchema,
} from "@/zod/schema/admin-broadcast";

/** Admin -> Notifications: announcements to one user or everyone. */
export const adminNotificationRouter = new Hono<ApiAuthEnv>()
  .use("*", adminMutationRateLimit)
  .get(
    "/",
    requireAuth,
    zValidator("query", listAdminBroadcastsQuerySchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "notifications.send");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      const result = await listAdminBroadcasts(c.req.valid("query"));

      return c.json(result, 200);
    },
  )
  .post(
    "/",
    requireAuth,
    // Answer `{ message }` so the form can show why (e.g. a past time).
    zValidator("json", createAdminBroadcastSchema, (result, c) => {
      if (!result.success) {
        return c.json({ message: getValidationMessage(result.error) }, 400);
      }
    }),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "notifications.send");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const broadcast = await createAdminBroadcast(
          c.req.valid("json"),
          adminUserResult.user.id,
        );

        return c.json({ broadcast }, 201);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .post(
    "/:id/cancel",
    requireAuth,
    zValidator("param", adminBroadcastIdParamsSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "notifications.send");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const broadcast = await cancelAdminBroadcast(c.req.valid("param").id);

        return c.json({ broadcast }, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  );
