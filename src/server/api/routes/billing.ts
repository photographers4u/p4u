import { createHash } from "node:crypto";
import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import z from "zod";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { getAdminUserOrResponse } from "@/server/api/lib/review-workflow";
import { collections } from "@/server/db";
import { isDuplicateKeyError } from "@/server/db/helpers/mongo";
import {
  setCashfreeMode,
  testCashfreeKeys,
  verifyWebhook,
} from "@/server/payments/cashfree";
import {
  formatReceiptNumber,
  renderBillingReceiptPdf,
} from "@/server/pdf/billing-receipt-pdf";
import {
  cancelPlan,
  compPlan,
  createPlan,
  endComp,
  getReceipt,
  handleSubscriptionEvent,
  refreshCheckout,
  startCheckout,
  updatePlan,
} from "@/server/services/billing";
import { idValueSchema } from "@/zod/helpers/base-schema";
import {
  checkoutInputSchema,
  compInputSchema,
  planInputSchema,
} from "@/zod/schema/billing";
import { fail, json } from "./studio";

const idParam = zValidator("param", z.object({ id: idValueSchema }));
const gatewayParam = zValidator(
  "param",
  z.object({ gatewayId: z.string().regex(/^p4u_[a-z0-9_]{6,60}$/) }),
);

/** Studio -> Plans & billing (owner only: billing.manage). */
export const studioBillingRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/checkout", json(checkoutInputSchema), async (c) => {
    try {
      const user = getRequiredUser(c);
      return c.json(
        await startCheckout(
          user.id,
          c.req.valid("json").planId,
          c.req.valid("json").source,
        ),
        200,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/checkout/:gatewayId/refresh", gatewayParam, async (c) => {
    try {
      const user = getRequiredUser(c);
      return c.json(
        await refreshCheckout(user.id, c.req.valid("param").gatewayId),
        200,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post(
    "/cancel",
    json(z.object({ reason: z.string().trim().max(500).nullable() })),
    async (c) => {
      try {
        const user = getRequiredUser(c);
        return c.json(
          await cancelPlan(user.id, c.req.valid("json").reason),
          200,
        );
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .get("/receipts/:id/pdf", idParam, async (c) => {
    try {
      const user = getRequiredUser(c);
      const data = await getReceipt(user.id, c.req.valid("param").id);
      const pdf = await renderBillingReceiptPdf(data);
      return c.body(new Uint8Array(pdf), 200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${formatReceiptNumber(data.payment.number)}.pdf"`,
        "Cache-Control": "private, no-store",
      });
    } catch (error) {
      return c.json(...fail(error));
    }
  });

/** Admin -> Billing: plans and free grants (plans.manage, admins only). */
export const adminBillingRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/plans", json(planInputSchema), async (c) => {
    const admin = getAdminUserOrResponse(c, "plans.manage");
    if (!admin.ok) return admin.response;
    try {
      return c.json(await createPlan(admin.user.id, c.req.valid("json")), 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/plans/:id", idParam, json(planInputSchema), async (c) => {
    const admin = getAdminUserOrResponse(c, "plans.manage");
    if (!admin.ok) return admin.response;
    try {
      return c.json(
        await updatePlan(c.req.valid("param").id, c.req.valid("json")),
        200,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/comps", json(compInputSchema), async (c) => {
    const admin = getAdminUserOrResponse(c, "plans.manage");
    if (!admin.ok) return admin.response;
    try {
      return c.json(await compPlan(admin.user.id, c.req.valid("json")), 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put(
    "/mode",
    json(z.object({ mode: z.enum(["test", "live"]) })),
    async (c) => {
      const admin = getAdminUserOrResponse(c, "plans.manage");
      if (!admin.ok) return admin.response;
      try {
        const { mode } = c.req.valid("json");
        const check = await testCashfreeKeys(mode);
        if (!check.ok) {
          return c.json({ message: `Not switched: ${check.message}` }, 400);
        }
        await setCashfreeMode(mode, admin.user.id);
        return c.json({ mode }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/mode/check",
    json(z.object({ mode: z.enum(["test", "live"]) })),
    async (c) => {
      const admin = getAdminUserOrResponse(c, "plans.manage");
      if (!admin.ok) return admin.response;
      return c.json(await testCashfreeKeys(c.req.valid("json").mode), 200);
    },
  )
  .delete("/comps/:id", idParam, async (c) => {
    const admin = getAdminUserOrResponse(c, "plans.manage");
    if (!admin.ok) return admin.response;
    try {
      await endComp(c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

const MAX_PAYLOAD = 64 * 1024;

/**
 * Cashfree webhooks: POST /api/webhooks/cashfree. Every delivery is checked
 * against our secret and logged once (a replay is a no-op). The merchant
 * account is shared with SalonOS, so non-P4U subscriptions are ignored.
 */
export const cashfreeWebhookRouter = new Hono<ApiAuthEnv>().post(
  "/",
  async (c) => {
    const raw = await c.req.text();
    const timestamp = c.req.header("x-webhook-timestamp");
    const signature = c.req.header("x-webhook-signature");
    const mode = await verifyWebhook(raw, timestamp, signature);
    let body: {
      type?: string;
      data?: Record<string, unknown> & {
        subscription_details?: { subscription_id?: string };
        subscription_id?: string;
      };
    } = {};
    try {
      body = JSON.parse(raw);
    } catch {
      // Not JSON (older form-post webhooks): logged below, then refused.
    }
    const type = String(body.type ?? "UNKNOWN");
    const gatewayId =
      body.data?.subscription_details?.subscription_id ??
      body.data?.subscription_id ??
      null;
    const eventId =
      c.req.header("x-idempotency-key") ??
      createHash("sha256").update(`${timestamp}:${raw}`).digest("hex");

    try {
      await collections.billingEvent.insertOne({
        _id: eventId,
        type,
        gatewayId: gatewayId ? String(gatewayId) : null,
        signatureValid: mode !== null,
        // Not secret: lets us re-check a failed signature offline.
        delivery: {
          timestamp: timestamp ?? null,
          signature: signature ?? null,
          version: c.req.header("x-webhook-version") ?? null,
          contentType: c.req.header("content-type") ?? null,
          raw: raw.length > MAX_PAYLOAD ? null : raw,
        },
        payload:
          raw.length > MAX_PAYLOAD
            ? { truncated: true, bytes: raw.length }
            : body,
        receivedAt: new Date(),
        processedAt: null,
        error: mode ? null : "Signature did not match",
      });
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        const seen = await collections.billingEvent.findOne({ _id: eventId });
        // Applied already: say OK so Cashfree stops retrying.
        if (seen?.processedAt)
          return c.json({ ok: true, duplicate: true }, 200);
      } else {
        console.warn("[cashfree-webhook] not logged", error);
      }
    }
    if (!mode) return c.json({ ok: false }, 401);
    if (!type.toUpperCase().includes("SUBSCRIPTION")) {
      return c.json({ ok: true }, 200);
    }
    try {
      await handleSubscriptionEvent(type, body.data);
      await collections.billingEvent.updateOne(
        { _id: eventId },
        { $set: { processedAt: new Date(), error: null } },
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      console.error("[cashfree-webhook] not applied", type, error);
      await collections.billingEvent.updateOne(
        { _id: eventId },
        { $set: { error: String((error as Error).message ?? error) } },
      );
      // Cashfree retries; handling is safe to repeat.
      return c.json({ ok: false }, 500);
    }
  },
);
