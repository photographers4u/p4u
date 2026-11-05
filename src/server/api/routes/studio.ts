import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import type { ZodType } from "zod";
import { getValidationMessage } from "@/lib/api-error";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { mapError } from "@/server/api/lib/route-helpers";
import {
  addProjectEvent,
  convertEnquiryToProject,
  createEnquiry,
  createMember,
  createProject,
  createStudio,
  deleteEnquiry,
  deleteMember,
  deleteProject,
  deleteProjectEvent,
  setEnquiryStatus,
  setProjectEventCrew,
  updateEnquiry,
  updateMember,
  updateProject,
  updateProjectEvent,
  updateStudio,
} from "@/server/services/studio";
import {
  enquiryInputSchema,
  enquiryStatusInputSchema,
  memberInputSchema,
  projectEventCrewInputSchema,
  projectEventInputSchema,
  projectInputSchema,
  studioEventParamSchema,
  studioIdParamSchema,
  studioInputSchema,
} from "@/zod/schema/studio";

/** JSON body validator that answers `{ message }` like every other error. */
export function json<T extends ZodType>(schema: T) {
  return zValidator("json", schema, (result, c) => {
    if (!result.success) {
      return c.json({ message: getValidationMessage(result.error) }, 400);
    }
  });
}

const idParam = zValidator("param", studioIdParamSchema);
const eventParam = zValidator("param", studioEventParamSchema);

export function fail(error: unknown) {
  const [status, message] = mapError(error);
  if (status === 500) console.error("[studio-api]", error);
  return [{ message }, status] as const;
}

export const studioRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .post("/", json(studioInputSchema), async (c) => {
    try {
      const studio = await createStudio(
        getRequiredUser(c),
        c.req.valid("json"),
      );
      return c.json({ id: studio.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/", json(studioInputSchema), async (c) => {
    try {
      await updateStudio(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  // Team ------------------------------------------------------------------
  .post("/members", json(memberInputSchema), async (c) => {
    try {
      const member = await createMember(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json({ id: member.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/members/:id", idParam, json(memberInputSchema), async (c) => {
    try {
      await updateMember(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete("/members/:id", idParam, async (c) => {
    try {
      await deleteMember(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  // Enquiries -------------------------------------------------------------
  .post("/enquiries", json(enquiryInputSchema), async (c) => {
    try {
      const enquiry = await createEnquiry(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json({ id: enquiry.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/enquiries/:id", idParam, json(enquiryInputSchema), async (c) => {
    try {
      await updateEnquiry(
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
    "/enquiries/:id/status",
    idParam,
    json(enquiryStatusInputSchema),
    async (c) => {
      try {
        await setEnquiryStatus(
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
  .post("/enquiries/:id/convert", idParam, async (c) => {
    try {
      const project = await convertEnquiryToProject(
        getRequiredUser(c).id,
        c.req.valid("param").id,
      );
      return c.json({ projectId: project.id }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete("/enquiries/:id", idParam, async (c) => {
    try {
      await deleteEnquiry(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  // Projects --------------------------------------------------------------
  .post("/projects", json(projectInputSchema), async (c) => {
    try {
      const project = await createProject(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json({ id: project.id }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .patch("/projects/:id", idParam, json(projectInputSchema), async (c) => {
    try {
      await updateProject(
        getRequiredUser(c).id,
        c.req.valid("param").id,
        c.req.valid("json"),
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .delete("/projects/:id", idParam, async (c) => {
    try {
      await deleteProject(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post(
    "/projects/:id/events",
    idParam,
    json(projectEventInputSchema),
    async (c) => {
      try {
        const event = await addProjectEvent(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        );
        return c.json({ id: event.id }, 201);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .patch(
    "/projects/:id/events/:eventId",
    eventParam,
    json(projectEventInputSchema),
    async (c) => {
      try {
        const { id, eventId } = c.req.valid("param");
        await updateProjectEvent(
          getRequiredUser(c).id,
          id,
          eventId,
          c.req.valid("json"),
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .patch(
    "/projects/:id/events/:eventId/crew",
    eventParam,
    json(projectEventCrewInputSchema),
    async (c) => {
      try {
        const { id, eventId } = c.req.valid("param");
        await setProjectEventCrew(
          getRequiredUser(c).id,
          id,
          eventId,
          c.req.valid("json").memberIds,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .delete("/projects/:id/events/:eventId", eventParam, async (c) => {
    try {
      const { id, eventId } = c.req.valid("param");
      await deleteProjectEvent(getRequiredUser(c).id, id, eventId);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });
