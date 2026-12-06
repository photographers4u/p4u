import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import { getCookie, setCookie } from "hono/cookie";
import { sheetAccessCookieName, sheetPath } from "@/lib/contact-sheet";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import {
  applyMediaResult,
  closeSheet,
  completeUploads,
  createSheet,
  deleteEdits,
  deletePhotos,
  deleteSheet,
  finalsZipUrl,
  getFinalsZipStatus,
  type MediaResult,
  markDelivered,
  originalDownloadUrl,
  publicImageUrl,
  reopenSheet,
  requestUploads,
  SHEET_ACCESS_MAX_AGE,
  setLove,
  setNote,
  startFinalsZip,
  startStudioZip,
  studioZipUrl,
  submitSelection,
  unlockSheet,
  updateSheet,
  verifyMediaSignature,
} from "@/server/services/contact-sheet";
import {
  sheetCreateInputSchema,
  sheetLoveInputSchema,
  sheetNoteInputSchema,
  sheetPhotoIdsSchema,
  sheetPhotoParamSchema,
  sheetPublicPhotoParamSchema,
  sheetSlugParamSchema,
  sheetSubmitInputSchema,
  sheetUnlockInputSchema,
  sheetUpdateInputSchema,
  sheetUploadCompleteSchema,
  sheetUploadInputSchema,
  sheetZipInputSchema,
} from "@/zod/schema/contact-sheet";
import { studioIdParamSchema } from "@/zod/schema/studio";
import { rateLimit } from "../lib/rate-limit";
import { fail, json } from "./studio";

const idParam = zValidator("param", studioIdParamSchema);
const photoParam = zValidator("param", sheetPhotoParamSchema);
const slugParam = zValidator("param", sheetSlugParamSchema);
const publicPhotoParam = zValidator("param", sheetPublicPhotoParamSchema);
const whichParam = zValidator(
  "param",
  studioIdParamSchema.extend(sheetZipInputSchema.shape),
);

/** Contact Sheets, managed from Studio (production.manage). */
export const studioSheetRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/", json(sheetCreateInputSchema), async (c) => {
    try {
      const result = await createSheet(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json(result, result.existing ? 200 : 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/:id", idParam, json(sheetUpdateInputSchema), async (c) => {
    try {
      await updateSheet(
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
      await deleteSheet(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/:id/reopen", idParam, async (c) => {
    try {
      await reopenSheet(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/:id/close", idParam, async (c) => {
    try {
      await closeSheet(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/:id/deliver", idParam, async (c) => {
    try {
      await markDelivered(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post(
    "/:id/uploads",
    rateLimit({ name: "sheet-uploads", limit: 120, windowSeconds: 60 }),
    idParam,
    json(sheetUploadInputSchema),
    async (c) => {
      try {
        const result = await requestUploads(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        );
        return c.json(result, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/:id/uploads/complete",
    idParam,
    json(sheetUploadCompleteSchema),
    async (c) => {
      try {
        const { kind, photoIds } = c.req.valid("json");
        const result = await completeUploads(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          kind,
          photoIds,
        );
        return c.json(result, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post("/:id/photos/delete", idParam, json(sheetPhotoIdsSchema), async (c) => {
    try {
      const result = await deletePhotos(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json").photoIds,
      );
      return c.json(result, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/:id/edits/delete", idParam, json(sheetPhotoIdsSchema), async (c) => {
    try {
      const result = await deleteEdits(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json").photoIds,
      );
      return c.json(result, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .get("/:id/photos/:photoId/original", photoParam, async (c) => {
    try {
      const { id, photoId } = c.req.valid("param");
      return c.redirect(
        await originalDownloadUrl(getRequiredUser(c).id, id, photoId),
        302,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/:id/zip", idParam, json(sheetZipInputSchema), async (c) => {
    try {
      const zip = await startStudioZip(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json").which,
      );
      return c.json({ zip }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .get("/:id/zip/:which", whichParam, async (c) => {
    try {
      const { id, which } = c.req.valid("param");
      return c.redirect(
        await studioZipUrl(getRequiredUser(c).id, id, which),
        302,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  });

function accessCookie(c: Context, slug: string) {
  return getCookie(c, sheetAccessCookieName(slug));
}

const publicReads = rateLimit({
  name: "sheet-public-read",
  limit: 600,
  windowSeconds: 60,
  byIp: true,
});
const publicWrites = rateLimit({
  name: "sheet-public-write",
  limit: 240,
  windowSeconds: 60,
  byIp: true,
  scope: (c) => c.req.param("slug"),
});

/** The client's side of a Contact Sheet: /s/[slug]. No login, PIN-gated. */
export const sheetPublicRouter = new Hono<ApiAuthEnv>()
  .post(
    "/:slug/unlock",
    rateLimit({
      name: "sheet-unlock",
      limit: 10,
      windowSeconds: 600,
      byIp: true,
      scope: (c) => c.req.param("slug"),
    }),
    slugParam,
    json(sheetUnlockInputSchema),
    async (c) => {
      try {
        const { slug } = c.req.valid("param");
        const value = await unlockSheet(slug, c.req.valid("json").pin);
        setCookie(c, sheetAccessCookieName(slug), value, {
          path: "/",
          httpOnly: true,
          secure: process.env.NODE_ENV === "production",
          sameSite: "Lax",
          maxAge: SHEET_ACCESS_MAX_AGE,
        });
        return c.json({ ok: true, path: sheetPath(slug) }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .put(
    "/:slug/photos/:photoId/love",
    publicWrites,
    publicPhotoParam,
    json(sheetLoveInputSchema),
    async (c) => {
      try {
        const { slug, photoId } = c.req.valid("param");
        const result = await setLove(
          slug,
          accessCookie(c, slug),
          photoId,
          c.req.valid("json").loved,
        );
        return c.json(result, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .put(
    "/:slug/photos/:photoId/note",
    publicWrites,
    publicPhotoParam,
    json(sheetNoteInputSchema),
    async (c) => {
      try {
        const { slug, photoId } = c.req.valid("param");
        await setNote(
          slug,
          accessCookie(c, slug),
          photoId,
          c.req.valid("json").note,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/:slug/submit",
    publicWrites,
    slugParam,
    json(sheetSubmitInputSchema),
    async (c) => {
      try {
        const { slug } = c.req.valid("param");
        const result = await submitSelection(
          slug,
          accessCookie(c, slug),
          c.req.valid("json").message,
        );
        return c.json(result, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .get(
    "/:slug/photos/:photoId/:size{preview|final|download}",
    publicReads,
    publicPhotoParam,
    async (c) => {
      try {
        const { slug, photoId } = c.req.valid("param");
        const size = c.req.param("size") as "preview" | "final" | "download";
        const url = await publicImageUrl(
          slug,
          accessCookie(c, slug),
          photoId,
          size,
        );
        c.header("Cache-Control", "private, max-age=600");
        return c.redirect(url, 302);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post("/:slug/finals-zip", publicWrites, slugParam, async (c) => {
    try {
      const { slug } = c.req.valid("param");
      const zip = await startFinalsZip(slug, accessCookie(c, slug));
      return c.json({ zip }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .get("/:slug/finals-zip", publicReads, slugParam, async (c) => {
    try {
      const { slug } = c.req.valid("param");
      const zip = await getFinalsZipStatus(slug, accessCookie(c, slug));
      return c.json({ zip }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .get("/:slug/finals-zip/download", publicReads, slugParam, async (c) => {
    try {
      const { slug } = c.req.valid("param");
      return c.redirect(await finalsZipUrl(slug, accessCookie(c, slug)), 302);
    } catch (error) {
      return c.json(...fail(error));
    }
  });

/**
 * Called by the Cloud Run media worker after it makes previews. Signed with
 * MEDIA_WORKER_SECRET (hex HMAC-SHA256 of the body in x-media-signature).
 */
export const mediaCallbackRouter = new Hono<ApiAuthEnv>().post(
  "/processed",
  async (c) => {
    const raw = await c.req.text();
    if (!verifyMediaSignature(raw, c.req.header("x-media-signature") ?? null)) {
      return c.json({ message: "Unauthorized" }, 401);
    }
    let payload: MediaResult;
    try {
      payload = JSON.parse(raw) as MediaResult;
    } catch {
      return c.json({ message: "Bad payload" }, 400);
    }
    if (
      typeof payload?.key !== "string" ||
      !payload.key.startsWith("sheets/")
    ) {
      return c.json({ message: "Bad payload" }, 400);
    }
    try {
      const result = await applyMediaResult(payload);
      // Unknown keys (photo deleted meanwhile) are fine: 200 stops retries.
      return c.json(result, 200);
    } catch (error) {
      console.error("[media] callback failed", error);
      return c.json({ message: "Failed" }, 500);
    }
  },
);
