import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import z from "zod";
import { formatQuoteNumber } from "@/lib/studio";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { renderQuotePdf } from "@/server/pdf/quote-pdf";
import { buildCalendarFeed } from "@/server/services/studio-calendar";
import {
  recordLandingVisit,
  submitLandingEnquiry,
  submitProfileEnquiry,
  updateLandingPage,
} from "@/server/services/studio-leads";
import {
  convertQuotationToProject,
  createPortalRequest,
  createQuotation,
  createStudioRequest,
  createTask,
  createTransaction,
  deleteClientRequest,
  deleteQuotation,
  deleteTask,
  deleteTransaction,
  ensurePortalToken,
  getPublicQuotation,
  respondToQuotation,
  saveDataRecord,
  sendContract,
  setQuotationStatus,
  setTaskStatus,
  updateClientRequest,
  updateQuotation,
  updateQuoteSettings,
  updateTask,
} from "@/server/services/studio-ops";
import {
  PORTAL_ACCESS_MAX_AGE,
  portalAccessCookieName,
  readCookie,
  signPortalContract,
  unlockPortal,
} from "@/server/services/studio-portal";
import {
  clientRequestInputSchema,
  clientRequestUpdateSchema,
  dataRecordInputSchema,
  landingPageInputSchema,
  landingSlugParamSchema,
  landingVisitInputSchema,
  photographerIdParamSchema,
  portalSignInputSchema,
  portalTokenParamSchema,
  portalUnlockInputSchema,
  publicEnquiryInputSchema,
  publicQuoteResponseSchema,
  publicRequestInputSchema,
  quotationInputSchema,
  quotationStatusInputSchema,
  quoteSettingsInputSchema,
  studioIdParamSchema,
  taskInputSchema,
  taskStatusInputSchema,
  transactionInputSchema,
} from "@/zod/schema/studio";
import { clientIp, rateLimit } from "../lib/rate-limit";
import { fail, json } from "./studio";

const idParam = zValidator("param", studioIdParamSchema);
const tokenParam = zValidator("param", portalTokenParamSchema);

export const studioFinanceRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/", json(transactionInputSchema), async (c) => {
    try {
      const row = await createTransaction(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json({ id: row.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete("/:id", idParam, async (c) => {
    try {
      await deleteTransaction(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

export const studioQuotationRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .patch("/settings", json(quoteSettingsInputSchema), async (c) => {
    try {
      await updateQuoteSettings(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/", json(quotationInputSchema), async (c) => {
    try {
      const quotation = await createQuotation(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json({ id: quotation.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/:id", idParam, json(quotationInputSchema), async (c) => {
    try {
      await updateQuotation(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch(
    "/:id/status",
    idParam,
    json(quotationStatusInputSchema),
    async (c) => {
      try {
        await setQuotationStatus(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json").status,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post("/:id/convert", idParam, async (c) => {
    try {
      const project = await convertQuotationToProject(
        getRequiredUser(c).id,
        c.req.valid("param").id,
      );
      return c.json({ projectId: project.id }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete("/:id", idParam, async (c) => {
    try {
      await deleteQuotation(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

export const studioTaskRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/", json(taskInputSchema), async (c) => {
    try {
      const task = await createTask(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ id: task.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/:id", idParam, json(taskInputSchema), async (c) => {
    try {
      await updateTask(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/:id/status", idParam, json(taskStatusInputSchema), async (c) => {
    try {
      await setTaskStatus(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json").status,
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete("/:id", idParam, async (c) => {
    try {
      await deleteTask(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

export const studioRequestRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/contract/:id/send", idParam, async (c) => {
    try {
      const result = await sendContract(
        getRequiredUser(c).id,
        c.req.valid("param").id,
      );
      return c.json(result, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/portal/:id", idParam, async (c) => {
    try {
      const token = await ensurePortalToken(
        getRequiredUser(c).id,
        c.req.valid("param").id,
      );
      return c.json({ token }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/", json(clientRequestInputSchema), async (c) => {
    try {
      const request = await createStudioRequest(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json({ id: request.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/:id", idParam, json(clientRequestUpdateSchema), async (c) => {
    try {
      await updateClientRequest(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete("/:id", idParam, async (c) => {
    try {
      await deleteClientRequest(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

export const studioDataRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .put("/", json(dataRecordInputSchema), async (c) => {
    try {
      await saveDataRecord(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

export const studioLandingRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .patch("/", json(landingPageInputSchema), async (c) => {
    try {
      await updateLandingPage(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

const slugParam = zValidator("param", landingSlugParamSchema);

// Public endpoints are unauthenticated, so every limit counts per IP.
const visitLimit = rateLimit({
  name: "landing-visit",
  limit: 30,
  windowSeconds: 600,
  byIp: true,
  scope: (c) => c.req.param("slug"),
});
const enquiryLimit = rateLimit({
  name: "public-enquiry",
  limit: 5,
  windowSeconds: 600,
  byIp: true,
});
const quoteResponseLimit = rateLimit({
  name: "quote-respond",
  limit: 10,
  windowSeconds: 600,
  byIp: true,
});
const quotePdfLimit = rateLimit({
  name: "quote-pdf",
  limit: 30,
  windowSeconds: 600,
  byIp: true,
});
const portalUnlockLimit = rateLimit({
  name: "portal-unlock",
  limit: 10,
  windowSeconds: 600,
  byIp: true,
});
const portalWriteLimit = rateLimit({
  name: "portal-write",
  limit: 20,
  windowSeconds: 600,
  byIp: true,
  scope: (c) => c.req.param("token"),
});

/**
 * Client-facing endpoints: secret-token links (quotes, portals) and the
 * public enquiry forms (landing pages, p4u profiles).
 */
export const studioPublicRouter = new Hono<ApiAuthEnv>()
  // Calendar apps poll this; the token in the URL is the credential.
  .get(
    "/calendar/:file",
    rateLimit({
      name: "calendar-feed",
      limit: 60,
      windowSeconds: 600,
      byIp: true,
    }),
    async (c) => {
      const token = c.req.param("file").replace(/\.ics$/, "");
      if (!/^[a-z0-9]{32}$/.test(token)) return c.text("Not found", 404);
      const body = await buildCalendarFeed(token);
      if (!body) return c.text("Not found", 404);
      return c.body(body, 200, {
        "Content-Type": "text/calendar; charset=utf-8",
        "Content-Disposition": 'inline; filename="shoots.ics"',
        "Cache-Control": "private, max-age=300",
      });
    },
  )
  .post(
    "/book/:slug/visit",
    visitLimit,
    slugParam,
    json(landingVisitInputSchema),
    async (c) => {
      try {
        const { src, campaign } = c.req.valid("json");
        await recordLandingVisit(c.req.valid("param").slug, src, campaign);
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/book/:slug/enquiries",
    enquiryLimit,
    slugParam,
    json(publicEnquiryInputSchema),
    async (c) => {
      try {
        await submitLandingEnquiry(
          c.req.valid("param").slug,
          c.req.valid("json"),
        );
        return c.json({ ok: true }, 201);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/profile/:photographerId/enquiries",
    enquiryLimit,
    zValidator("param", photographerIdParamSchema),
    json(publicEnquiryInputSchema),
    async (c) => {
      try {
        await submitProfileEnquiry(
          c.req.valid("param").photographerId,
          c.req.valid("json"),
          c.get("user")?.id ?? null,
        );
        return c.json({ ok: true }, 201);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .get(
    "/quotes/:token/pdf",
    quotePdfLimit,
    tokenParam,
    zValidator("query", z.object({ download: z.literal("1").optional() })),
    async (c) => {
      const data = await getPublicQuotation(c.req.valid("param").token);
      if (!data) return c.text("Not found", 404);
      const pdf = await renderQuotePdf(data);
      const fileName = `Quotation-${formatQuoteNumber(data.quotation.number)}.pdf`;
      return c.body(new Uint8Array(pdf), 200, {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${c.req.valid("query").download ? "attachment" : "inline"}; filename="${fileName}"`,
        "Cache-Control": "private, no-store",
      });
    },
  )
  .post(
    "/quotes/:token/respond",
    quoteResponseLimit,
    tokenParam,
    json(publicQuoteResponseSchema),
    async (c) => {
      try {
        const quotation = await respondToQuotation(
          c.req.valid("param").token,
          c.req.valid("json"),
        );
        return c.json({ status: quotation.status }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/portal/:token/requests",
    portalWriteLimit,
    tokenParam,
    json(publicRequestInputSchema),
    async (c) => {
      try {
        const { token } = c.req.valid("param");
        await createPortalRequest(
          token,
          c.req.valid("json"),
          readCookie(c.req.header("cookie"), portalAccessCookieName(token)),
        );
        return c.json({ ok: true }, 201);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/portal/:token/unlock",
    portalUnlockLimit,
    tokenParam,
    json(portalUnlockInputSchema),
    async (c) => {
      try {
        const { token } = c.req.valid("param");
        const value = await unlockPortal(token, c.req.valid("json").pin);
        setCookie(c, portalAccessCookieName(token), value, {
          httpOnly: true,
          sameSite: "Lax",
          secure: process.env.NODE_ENV === "production",
          path: "/",
          maxAge: PORTAL_ACCESS_MAX_AGE,
        });
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/portal/:token/sign",
    portalWriteLimit,
    tokenParam,
    json(portalSignInputSchema),
    async (c) => {
      try {
        const { token } = c.req.valid("param");
        await signPortalContract(
          token,
          readCookie(c.req.header("cookie"), portalAccessCookieName(token)),
          c.req.valid("json").name,
          { ip: clientIp(c), userAgent: c.req.header("user-agent") ?? null },
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  );
