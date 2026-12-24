import { zValidator } from "@hono/zod-validator";
import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import type { ZodType } from "zod";
import { getValidationMessage } from "@/lib/api-error";
import { ACTIVE_STUDIO_COOKIE } from "@/lib/studio-permissions";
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
  listStudioMemberships,
  setEnquiryStatus,
  setMemberAccess,
  setProjectDeliverables,
  setProjectEventCrew,
  setProjectPayments,
  setProjectTeam,
  setProjectWhatsappGroup,
  updateEnquiry,
  updateMember,
  updateProject,
  updateProjectEvent,
  updateStudio,
} from "@/server/services/studio";
import {
  getCalendarFeed,
  resetCalendarFeed,
} from "@/server/services/studio-calendar";
import { updateProjectQuote } from "@/server/services/studio-documents";
import {
  inviteP4uPhotographer,
  leaveTeam,
  listMyInvites,
  respondToInvite,
  searchP4uPhotographers,
} from "@/server/services/studio-invites";
import { setAcceptingEnquiries } from "@/server/services/studio-leads";
import {
  bookEnquiry,
  deleteFollowUp,
  deleteQuoteTemplate,
  recordFollowUpResult,
  scheduleFollowUp,
  sendQuickQuote,
} from "@/server/services/studio-pipeline";
import { updateProjectContract } from "@/server/services/studio-portal";
import {
  saveContractTemplate,
  saveInvoiceSettings,
  saveNotifySettings,
  savePaymentDetails,
  savePaymentSettings,
  saveStudioPackages,
  saveStudioServices,
} from "@/server/services/studio-services";
import {
  activeStudioInputSchema,
  contractTemplateInputSchema,
  enquiryAvailabilityInputSchema,
  enquiryBookInputSchema,
  enquiryInputSchema,
  enquiryStatusInputSchema,
  followUpInputSchema,
  followUpResultInputSchema,
  invoiceSettingsInputSchema,
  memberAccessInputSchema,
  memberInputSchema,
  memberInviteInputSchema,
  memberInviteResponseSchema,
  notifySettingsInputSchema,
  p4uPhotographerSearchSchema,
  paymentDetailsInputSchema,
  paymentSettingsInputSchema,
  projectContractInputSchema,
  projectDeliverablesInputSchema,
  projectEventCrewInputSchema,
  projectEventInputSchema,
  projectInputSchema,
  projectPaymentsInputSchema,
  projectQuoteInputSchema,
  projectTeamInputSchema,
  projectWhatsappGroupInputSchema,
  quickQuoteInputSchema,
  studioEventParamSchema,
  studioFollowUpParamSchema,
  studioIdParamSchema,
  studioInputSchema,
  studioPackagesInputSchema,
  studioServicesInputSchema,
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
  .put("/payment-settings", json(paymentSettingsInputSchema), async (c) => {
    try {
      await savePaymentSettings(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/calendar-feed", async (c) => {
    try {
      return c.json(await getCalendarFeed(getRequiredUser(c).id), 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post("/calendar-feed/reset", async (c) => {
    try {
      return c.json(await resetCalendarFeed(getRequiredUser(c).id), 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/notify-settings", json(notifySettingsInputSchema), async (c) => {
    try {
      await saveNotifySettings(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/contract-template", json(contractTemplateInputSchema), async (c) => {
    try {
      await saveContractTemplate(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/payment-details", json(paymentDetailsInputSchema), async (c) => {
    try {
      await savePaymentDetails(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/invoice-settings", json(invoiceSettingsInputSchema), async (c) => {
    try {
      await saveInvoiceSettings(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/packages", json(studioPackagesInputSchema), async (c) => {
    try {
      await saveStudioPackages(
        getRequiredUser(c).id,
        c.req.valid("json").packages,
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .put("/services", json(studioServicesInputSchema), async (c) => {
    try {
      const result = await saveStudioServices(
        getRequiredUser(c).id,
        c.req.valid("json"),
      );
      return c.json(result, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .get(
    "/team/p4u-search",
    zValidator("query", p4uPhotographerSearchSchema, (result, c) => {
      if (!result.success) {
        return c.json({ message: getValidationMessage(result.error) }, 400);
      }
    }),
    async (c) => {
      try {
        const results = await searchP4uPhotographers(
          getRequiredUser(c).id,
          c.req.valid("query").q,
        );
        return c.json({ results }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .patch(
    "/members/:id/access",
    idParam,
    json(memberAccessInputSchema),
    async (c) => {
      try {
        const result = await setMemberAccess(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json").accessLevel,
        );
        return c.json(result, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .put("/active", json(activeStudioInputSchema), async (c) => {
    const user = getRequiredUser(c);
    const { studioId } = c.req.valid("json");
    if (studioId) {
      const memberships = await listStudioMemberships(user.id);
      if (!memberships.some((m) => m.studio.id === studioId)) {
        return c.json({ message: "You're not on that studio's team." }, 403);
      }
      setCookie(c, ACTIVE_STUDIO_COOKIE, studioId, {
        path: "/",
        httpOnly: true,
        sameSite: "Lax",
        secure: process.env.NODE_ENV === "production",
        maxAge: 60 * 60 * 24 * 180,
      });
    } else {
      deleteCookie(c, ACTIVE_STUDIO_COOKIE, { path: "/" });
    }
    return c.json({ ok: true }, 200);
  })
  .post("/members/invite", json(memberInviteInputSchema), async (c) => {
    try {
      await inviteP4uPhotographer(getRequiredUser(c).id, c.req.valid("json"));
      return c.json({ ok: true }, 201);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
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
  .patch(
    "/enquiry-availability",
    json(enquiryAvailabilityInputSchema),
    async (c) => {
      try {
        await setAcceptingEnquiries(
          getRequiredUser(c).id,
          c.req.valid("json").acceptingEnquiries,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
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
  .post(
    "/enquiries/:id/quick-quote",
    idParam,
    json(quickQuoteInputSchema),
    async (c) => {
      try {
        const quote = await sendQuickQuote(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        );
        return c.json(quote, 201);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/enquiries/:id/book",
    idParam,
    json(enquiryBookInputSchema),
    async (c) => {
      try {
        const project = await bookEnquiry(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        );
        return c.json({ projectId: project.id }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post(
    "/enquiries/:id/follow-ups",
    idParam,
    json(followUpInputSchema),
    async (c) => {
      try {
        const followUp = await scheduleFollowUp(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json"),
        );
        return c.json({ id: followUp.id }, 201);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .patch(
    "/enquiries/:id/follow-ups/:followUpId",
    zValidator("param", studioFollowUpParamSchema),
    json(followUpResultInputSchema),
    async (c) => {
      try {
        const { id, followUpId } = c.req.valid("param");
        await recordFollowUpResult(
          getRequiredUser(c).id,
          id,
          followUpId,
          c.req.valid("json"),
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .delete(
    "/enquiries/:id/follow-ups/:followUpId",
    zValidator("param", studioFollowUpParamSchema),
    async (c) => {
      try {
        const { id, followUpId } = c.req.valid("param");
        await deleteFollowUp(getRequiredUser(c).id, id, followUpId);
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .delete("/quote-templates/:id", idParam, async (c) => {
    try {
      await deleteQuoteTemplate(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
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
  .patch(
    "/projects/:id/whatsapp-group",
    idParam,
    json(projectWhatsappGroupInputSchema),
    async (c) => {
      try {
        await setProjectWhatsappGroup(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json").url,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .patch(
    "/projects/:id/contract",
    idParam,
    json(projectContractInputSchema),
    async (c) => {
      try {
        await updateProjectContract(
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
  .put(
    "/projects/:id/team",
    idParam,
    json(projectTeamInputSchema),
    async (c) => {
      try {
        await setProjectTeam(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json").team,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .patch(
    "/projects/:id/payments",
    idParam,
    json(projectPaymentsInputSchema),
    async (c) => {
      try {
        await setProjectPayments(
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
  .put(
    "/projects/:id/deliverables",
    idParam,
    json(projectDeliverablesInputSchema),
    async (c) => {
      try {
        await setProjectDeliverables(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json").items,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .patch(
    "/projects/:id/quote",
    idParam,
    json(projectQuoteInputSchema),
    async (c) => {
      try {
        await updateProjectQuote(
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

/** The invited photographer's side: see, accept, decline and leave teams. */
export const studioInviteRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)
  .get("/", async (c) => {
    try {
      return c.json(await listMyInvites(getRequiredUser(c).id), 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })
  .post(
    "/:id/respond",
    idParam,
    json(memberInviteResponseSchema),
    async (c) => {
      try {
        await respondToInvite(
          getRequiredUser(c).id,
          c.req.valid("param").id,
          c.req.valid("json").accept,
        );
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )
  .post("/:id/leave", idParam, async (c) => {
    try {
      await leaveTeam(getRequiredUser(c).id, c.req.valid("param").id);
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  });
