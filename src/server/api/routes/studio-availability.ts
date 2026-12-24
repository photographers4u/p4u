import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import {
  addAvailabilityBlock,
  removeAvailabilityBlock,
  setAvailabilityPublic,
} from "@/server/services/studio-availability";
import {
  availabilityBlockSchema,
  availabilityDateParamSchema,
  availabilitySettingsSchema,
} from "@/zod/schema/studio-availability";
import { fail, json } from "./studio";

export const studioAvailabilityRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .put("/", json(availabilitySettingsSchema), async (c) => {
    try {
      await setAvailabilityPublic(
        getRequiredUser(c).id,
        c.req.valid("json").public,
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/blocks", json(availabilityBlockSchema), async (c) => {
    try {
      await addAvailabilityBlock(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete(
    "/blocks/:date",
    zValidator("param", availabilityDateParamSchema),
    async (c) => {
      try {
        await removeAvailabilityBlock(
          getRequiredUser(c).id,
          c.req.valid("param").date,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  );
