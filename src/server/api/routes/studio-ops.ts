import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { setCookie } from "hono/cookie";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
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
  respondToQuotation,
  saveDataRecord,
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

/**
 * Client-facing endpoints: secret-token links (quotes, portals) and the
 * public enquiry forms (landing pages, p4u profiles).
 */
export const studioPublicRouter = new Hono<ApiAuthEnv>()
  .post(
    "/book/:slug/visit",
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
  .post(
    "/quotes/:token/respond",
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
    tokenParam,
    json(portalSignInputSchema),
    async (c) => {
      try {
        const { token } = c.req.valid("param");
        await signPortalContract(
          token,
          readCookie(c.req.header("cookie"), portalAccessCookieName(token)),
          c.req.valid("json").name,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  );
