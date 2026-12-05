import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import { deliveryPath, deliveryUnlockCookieName } from "@/lib/delivery";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import {
  clearDeliveryPassword,
  createDelivery,
  setDeliveryPassword,
  setDeliveryStatus,
  unlockDelivery,
  updateDeliveryContent,
} from "@/server/services/studio-delivery";
import { studioIdParamSchema } from "@/zod/schema/studio";
import {
  deliveryContentInputSchema,
  deliveryCreateInputSchema,
  deliveryPasswordInputSchema,
  deliverySlugParamSchema,
  deliveryStatusInputSchema,
  deliveryUnlockInputSchema,
} from "@/zod/schema/studio-delivery";
import { rateLimit } from "../lib/rate-limit";
import { fail, json } from "./studio";

const idParam = zValidator("param", studioIdParamSchema);

/** Deliverables pages, managed from Studio. */
export const studioDeliveryRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/", json(deliveryCreateInputSchema), async (c) => {
    try {
      const delivery = await createDelivery(
        getRequiredUser(c).id,
        c.req.valid("json").projectId,
      );
      return c.json({ id: delivery.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/:id", idParam, json(deliveryContentInputSchema), async (c) => {
    try {
      await updateDeliveryContent(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/:id/status", idParam, json(deliveryStatusInputSchema), async (c) => {
    try {
      await setDeliveryStatus(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json").status,
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put(
    "/:id/password",
    idParam,
    json(deliveryPasswordInputSchema),
    async (c) => {
      try {
        await setDeliveryPassword(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .delete("/:id/password", idParam, async (c) => {
    try {
      await clearDeliveryPassword(
        getRequiredUser(c).id,
        c.req.valid("param").id,
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

/** Password check for a client opening /d/[slug]. */
export const deliveryPublicRouter = new Hono<ApiAuthEnv>().post(
  "/:slug/unlock",
  rateLimit({
    name: "delivery-unlock",
    limit: 10,
    windowSeconds: 600,
    byIp: true,
  }),
  zValidator("param", deliverySlugParamSchema),
  json(deliveryUnlockInputSchema),
  async (c) => {
    try {
      const { slug } = c.req.valid("param");
      const token = await unlockDelivery(slug, c.req.valid("json").password);

      setCookie(c, deliveryUnlockCookieName(slug), token, {
        path: deliveryPath(slug),
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "Lax",
        maxAge: 60 * 60 * 24 * 30,
      });
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  },
);
