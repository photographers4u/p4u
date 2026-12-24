import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import z from "zod";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { getAdminUserOrResponse } from "@/server/api/lib/review-workflow";
import {
  moderateReview,
  replyToReview,
  requestReview,
  submitReview,
} from "@/server/services/reviews";
import { idValueSchema } from "@/zod/helpers";
import {
  reviewModerationSchema,
  reviewReplySchema,
  reviewSubmitSchema,
  reviewTokenParamSchema,
} from "@/zod/schema/review";
import { rateLimit } from "../lib/rate-limit";
import { fail, json } from "./studio";

const idParam = zValidator("param", z.object({ id: idValueSchema }));

/** Studio side: ask a client for a review, reply to reviews. */
export const studioReviewRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/request/:id", idParam, async (c) => {
    try {
      const result = await requestReview(
        getRequiredUser(c).id,
        c.req.valid("param").id,
      );
      return c.json(
        {
          path: `/review/${result.review.token}`,
          emailed: result.emailed,
          status: result.review.status,
        },
        200,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/:id/reply", idParam, json(reviewReplySchema), async (c) => {
    try {
      await replyToReview(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json").reply,
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

/** P4U staff: hide or restore a review. */
export const adminReviewRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .patch("/:id", idParam, json(reviewModerationSchema), async (c) => {
    const admin = getAdminUserOrResponse(c, "reviews.moderate");
    if (!admin.ok) return admin.response;
    try {
      const { status, reason } = c.req.valid("json");
      await moderateReview(
        admin.user.id,
        c.req.valid("param").id,
        status,
        reason,
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

/** Client side: the review link is the credential. */
export const reviewPublicRouter = new Hono<ApiAuthEnv>().post(
  "/:token",
  rateLimit({
    name: "review-submit",
    limit: 5,
    windowSeconds: 600,
    byIp: true,
  }),
  zValidator("param", reviewTokenParamSchema),
  json(reviewSubmitSchema),
  async (c) => {
    try {
      await submitReview(c.req.valid("param").token, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  },
);
