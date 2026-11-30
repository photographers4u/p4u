import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { mapError } from "@/server/api/lib/route-helpers";
import {
  recordContactClick,
  recordGatedContactAttempt,
} from "@/server/services/photographer-event";
import { recordProfileCallLead } from "@/server/services/studio-leads";
import { recordPhotographerContactEventSchema } from "@/zod/schema/photographer-event";

export const photographerEventRouter = new Hono<ApiAuthEnv>()
  .post(
    "/contact",
    requireAuth,
    zValidator("json", recordPhotographerContactEventSchema),
    async (c) => {
      try {
        const user = getRequiredUser(c);
        const { photographerId, method } = c.req.valid("json");

        await recordContactClick({
          photographerId,
          viewerUserId: user.id,
          method,
        });

        if (method === "call") {
          try {
            await recordProfileCallLead(photographerId, user.id);
          } catch (error) {
            // The call itself already happened; a CRM hiccup shouldn't 500.
            console.error("[photographer-event] call lead failed", error);
          }
        }

        return c.json({ ok: true }, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  // Signed-out visitors: the click sends them to sign in, so it is recorded as
  // an attempt, never as a contact or a studio lead.
  .post(
    "/contact-attempt",
    zValidator("json", recordPhotographerContactEventSchema),
    async (c) => {
      if (c.get("user")) {
        // Signed-in clicks go through /contact.
        return c.body(null, 204);
      }

      const { photographerId, method } = c.req.valid("json");
      const clientKey =
        c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ||
        c.req.header("x-real-ip") ||
        "unknown";

      await recordGatedContactAttempt({ photographerId, method, clientKey });

      return c.body(null, 204);
    },
  );
