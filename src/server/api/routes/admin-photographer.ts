import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { z } from "zod";
import { adminMutationRateLimit } from "@/server/api/lib/rate-limit";
import {
  type ApiAuthEnv,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import {
  API_CACHE_NAMESPACES,
  invalidateApiCacheNamespaces,
} from "@/server/api/lib/response-cache";
import { getAdminUserOrResponse } from "@/server/api/lib/review-workflow";
import { mapError } from "@/server/api/lib/route-helpers";
import { staffNoteDal } from "@/server/db/dal/staff-note";
import { STAFF_NOTE_MAX_LENGTH } from "@/server/db/schema/staff-note";
import { invalidateAdminMetrics } from "@/server/lib/admin-metrics-cache";
import {
  createAdminPhotographer,
  syncAdminPhotographerSpecialitiesById,
  updateAdminPhotographerAvatarById,
  updateAdminPhotographerContactById,
  updateAdminPhotographerProfileById,
} from "@/server/services/admin-photographer";
import {
  getAdminPhotographerEntryById,
  reviewPhotographerById,
  setPhotographerFeaturedById,
} from "@/server/services/photographer";
import {
  deletePortfolioUploadByPhotographerId,
  reorderPortfolioUploadsByPhotographerId,
  setPortfolioUploadPinnedByPhotographerId,
} from "@/server/services/photographer-upload";
import { recordStaffActivity } from "@/server/services/staff-activity";
import { idValueSchema } from "@/zod/helpers";
import {
  createAdminPhotographerSchema,
  photographerIdParamsSchema,
  savePhotographerAvatarStepSchema,
  syncAdminPhotographerSpecialitiesSchema,
  updatePhotographerProfileSchema,
} from "@/zod/schema/photographer";
import { savePhotographerContactSchema } from "@/zod/schema/photographer-contact";
import {
  reorderPhotographerUploadsSchema,
  setPhotographerUploadPinnedSchema,
} from "@/zod/schema/photographer-upload";

const PHOTOGRAPHER_MUTATION_CACHE_NAMESPACES = [
  API_CACHE_NAMESPACES.publicPhotographerDirectory,
  API_CACHE_NAMESPACES.publicPhotographerDetails,
] as const;
const PUBLIC_PHOTOGRAPHER_CACHE_INVALIDATION_BYPASS_SECONDS = 300;

const photographerUploadIdParamsSchema = z.object({
  id: idValueSchema,
  uploadId: idValueSchema,
});

async function invalidatePhotographerCacheIfPublished(photographerId: string) {
  const entry = await getAdminPhotographerEntryById(photographerId);

  if (entry.isPublished) {
    await invalidateApiCacheNamespaces(
      [...PHOTOGRAPHER_MUTATION_CACHE_NAMESPACES],
      {
        bypassSeconds: PUBLIC_PHOTOGRAPHER_CACHE_INVALIDATION_BYPASS_SECONDS,
      },
    );
  }
}

const staffNoteSchema = z.object({
  body: z.string().trim().min(1).max(STAFF_NOTE_MAX_LENGTH),
});

const BULK_ACTION_LIMIT = 100;

const bulkActionSchema = z.object({
  ids: z.array(idValueSchema).min(1).max(BULK_ACTION_LIMIT),
  action: z.enum(["approve", "feature", "unfeature"]),
});

const BULK_ACTION_PERMISSIONS = {
  approve: "photographer.review",
  feature: "photographer.feature",
  unfeature: "photographer.feature",
} as const;

export const adminPhotographerRouter = new Hono<ApiAuthEnv>()
  .use("*", adminMutationRateLimit)
  .post(
    "/:id/notes",
    requireAuth,
    zValidator("param", photographerIdParamsSchema),
    zValidator("json", staffNoteSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const { id } = c.req.valid("param");
        // Confirms the photographer exists before attaching a note to it.
        await getAdminPhotographerEntryById(id);
        const note = await staffNoteDal.create(
          adminUserResult.user,
          id,
          c.req.valid("json").body,
        );
        return c.json(note, 201);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  /**
   * Applies one action to many photographers. Each runs on its own (with its
   * own history entry), so one ineligible profile does not block the rest;
   * the response says which succeeded and why the others did not.
   */
  .post(
    "/bulk",
    requireAuth,
    zValidator("json", bulkActionSchema),
    async (c) => {
      const { ids, action } = c.req.valid("json");
      const adminUserResult = getAdminUserOrResponse(
        c,
        BULK_ACTION_PERMISSIONS[action],
      );

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      const actor = adminUserResult.user;
      const succeeded: string[] = [];
      const failed: { id: string; message: string }[] = [];

      for (const id of new Set(ids)) {
        try {
          if (action === "approve") {
            await reviewPhotographerById(id, actor, {
              status: "approved",
              rejectionReason: null,
            });
          } else {
            await setPhotographerFeaturedById(id, action === "feature", actor);
          }
          succeeded.push(id);
        } catch (error) {
          failed.push({ id, message: mapError(error)[1] });
        }
      }

      if (succeeded.length > 0) {
        invalidateAdminMetrics();
        await invalidateApiCacheNamespaces(
          [...PHOTOGRAPHER_MUTATION_CACHE_NAMESPACES],
          {
            bypassSeconds:
              PUBLIC_PHOTOGRAPHER_CACHE_INVALIDATION_BYPASS_SECONDS,
          },
        );
      }

      return c.json({ succeeded, failed }, 200);
    },
  )
  .post(
    "/",
    requireAuth,
    zValidator("json", createAdminPhotographerSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.create");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const result = await createAdminPhotographer(
          c.req.valid("json"),
          adminUserResult.user,
        );
        invalidateAdminMetrics();

        return c.json(result, 201);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .patch(
    "/:id/profile",
    requireAuth,
    zValidator("param", photographerIdParamsSchema),
    zValidator("json", updatePhotographerProfileSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const id = c.req.valid("param").id;
        const entry = await updateAdminPhotographerProfileById(
          id,
          c.req.valid("json"),
        );
        await invalidatePhotographerCacheIfPublished(id);
        invalidateAdminMetrics();
        await recordStaffActivity(
          adminUserResult.user,
          "photographer_profile_edited",
          entry,
        );

        return c.json(entry, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .patch(
    "/:id/avatar",
    requireAuth,
    zValidator("param", photographerIdParamsSchema),
    zValidator("json", savePhotographerAvatarStepSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const id = c.req.valid("param").id;
        const entry = await updateAdminPhotographerAvatarById(
          id,
          c.req.valid("json").avatar,
        );
        await invalidatePhotographerCacheIfPublished(id);
        invalidateAdminMetrics();
        await recordStaffActivity(
          adminUserResult.user,
          "photographer_avatar_updated",
          entry,
        );

        return c.json(entry, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .patch(
    "/:id/contact",
    requireAuth,
    zValidator("param", photographerIdParamsSchema),
    zValidator("json", savePhotographerContactSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const id = c.req.valid("param").id;
        const contact = await updateAdminPhotographerContactById(
          id,
          c.req.valid("json"),
        );
        await invalidatePhotographerCacheIfPublished(id);
        invalidateAdminMetrics();
        await recordStaffActivity(
          adminUserResult.user,
          "photographer_contact_updated",
          { id },
        );

        return c.json(contact, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .patch(
    "/:id/specialities",
    requireAuth,
    zValidator("param", photographerIdParamsSchema),
    zValidator("json", syncAdminPhotographerSpecialitiesSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const id = c.req.valid("param").id;
        const entry = await syncAdminPhotographerSpecialitiesById(
          id,
          c.req.valid("json").specialities,
        );
        await invalidatePhotographerCacheIfPublished(id);
        invalidateAdminMetrics();
        await recordStaffActivity(
          adminUserResult.user,
          "photographer_specialities_updated",
          entry,
        );

        return c.json(entry, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .patch(
    "/:id/uploads/:uploadId/pin",
    requireAuth,
    zValidator("param", photographerUploadIdParamsSchema),
    zValidator("json", setPhotographerUploadPinnedSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const { id, uploadId } = c.req.valid("param");
        const uploads = await setPortfolioUploadPinnedByPhotographerId(
          id,
          uploadId,
          c.req.valid("json"),
        );
        await invalidatePhotographerCacheIfPublished(id);
        invalidateAdminMetrics();
        await recordStaffActivity(
          adminUserResult.user,
          "photographer_portfolio_updated",
          {
            id,
          },
        );

        return c.json({ uploads }, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .patch(
    "/:id/uploads/reorder",
    requireAuth,
    zValidator("param", photographerIdParamsSchema),
    zValidator("json", reorderPhotographerUploadsSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const id = c.req.valid("param").id;
        const uploads = await reorderPortfolioUploadsByPhotographerId(
          id,
          c.req.valid("json"),
        );
        await invalidatePhotographerCacheIfPublished(id);
        invalidateAdminMetrics();
        await recordStaffActivity(
          adminUserResult.user,
          "photographer_portfolio_updated",
          {
            id,
          },
        );

        return c.json({ uploads }, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  )
  .delete(
    "/:id/uploads/:uploadId",
    requireAuth,
    zValidator("param", photographerUploadIdParamsSchema),
    async (c) => {
      const adminUserResult = getAdminUserOrResponse(c, "photographer.edit");

      if (!adminUserResult.ok) {
        return adminUserResult.response;
      }

      try {
        const { id, uploadId } = c.req.valid("param");
        const result = await deletePortfolioUploadByPhotographerId(
          id,
          uploadId,
        );
        await invalidatePhotographerCacheIfPublished(id);
        invalidateAdminMetrics();
        await recordStaffActivity(
          adminUserResult.user,
          "photographer_portfolio_updated",
          {
            id,
          },
        );

        return c.json(result, 200);
      } catch (error) {
        const [status, message] = mapError(error);
        return c.json({ message }, status);
      }
    },
  );
