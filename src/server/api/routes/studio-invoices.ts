import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import z from "zod";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { renderInvoicePdf } from "@/server/pdf/invoice-pdf";
import {
  claimInvoicePaid,
  createInvoice,
  deleteInvoice,
  getPublicInvoice,
  recordInvoicePayment,
  removeInvoicePayment,
  setInvoiceStatus,
  updateInvoice,
} from "@/server/services/studio-invoices";
import { studioIdParamSchema } from "@/zod/schema/studio";
import {
  invoiceInputSchema,
  invoicePaidClaimSchema,
  invoicePaymentInputSchema,
  invoicePaymentParamSchema,
  invoiceStatusInputSchema,
  invoiceTokenParamSchema,
} from "@/zod/schema/studio-invoice";
import { rateLimit } from "../lib/rate-limit";
import { fail, json } from "./studio";

const idParam = zValidator("param", studioIdParamSchema);

export const studioInvoiceRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/", json(invoiceInputSchema), async (c) => {
    try {
      const invoice = await createInvoice(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json(invoice, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/:id", idParam, json(invoiceInputSchema), async (c) => {
    try {
      const invoice = await updateInvoice(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json(invoice, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/:id/status", idParam, json(invoiceStatusInputSchema), async (c) => {
    try {
      const invoice = await setInvoiceStatus(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json").status,
      );
      return c.json(invoice, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post(
    "/:id/payments",
    idParam,
    json(invoicePaymentInputSchema),
    async (c) => {
      try {
        const invoice = await recordInvoicePayment(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        );
        return c.json(invoice, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .delete(
    "/:id/payments/:paymentId",
    zValidator("param", invoicePaymentParamSchema),
    async (c) => {
      try {
        const { id, paymentId } = c.req.valid("param");
        const invoice = await removeInvoicePayment(
          getRequiredUser(c).id,
          id,
          paymentId,
        );
        return c.json(invoice, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .delete("/:id", idParam, async (c) => {
    try {
      await deleteInvoice(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

const tokenParam = zValidator("param", invoiceTokenParamSchema);
const claimLimit = rateLimit({
  name: "invoice-claim",
  limit: 5,
  windowSeconds: 600,
  byIp: true,
  scope: (c) => c.req.param("token"),
});
const pdfLimit = rateLimit({
  name: "invoice-pdf",
  limit: 30,
  windowSeconds: 600,
  byIp: true,
});

/** Client-facing invoice endpoints; the secret token is the credential. */
export const invoicePublicRouter = new Hono<ApiAuthEnv>()
  .get(
    "/:token/pdf",
    pdfLimit,
    tokenParam,
    zValidator("query", z.object({ download: z.literal("1").optional() })),
    async (c) => {
      const data = await getPublicInvoice(c.req.valid("param").token);
      if (!data) return c.text("Not found", 404);
      const pdf = await renderInvoicePdf(data);
      const fileName = `${data.invoice.displayNumber}.pdf`.replace(
        /[^\w.-]/g,
        "_",
      );
      return c.body(new Uint8Array(pdf), 200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${c.req.valid("query").download ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "private, no-store",
      });
    },
  )
  .post(
    "/:token/paid",
    claimLimit,
    tokenParam,
    json(invoicePaidClaimSchema),
    async (c) => {
      try {
        await claimInvoicePaid(c.req.valid("param").token, c.req.valid("json"));
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  );
