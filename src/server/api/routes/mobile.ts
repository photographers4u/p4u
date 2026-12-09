import { zValidator } from "@hono/zod-validator";
import { type Context, Hono } from "hono";
import z from "zod";
import { getDashboardOverviewRangeFilters } from "@/lib/dashboard-overview-range";
import {
  addDays,
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_PAYMENT_MODES,
  DEFAULT_SPLIT_TEMPLATE,
  dateToKey,
  todayKey,
} from "@/lib/studio";
import { hasPaymentDetails } from "@/lib/studio-invoice";
import {
  type StudioPermission,
  studioCan,
  studioHomeFor,
  studioPermissions,
} from "@/lib/studio-permissions";
import {
  type ApiAuthEnv,
  getRequiredUser,
  requireAuth,
} from "@/server/api/lib/require-auth-middleware";
import { collections } from "@/server/db";
import { studioEnquiryDal } from "@/server/db/dal/studio";
import { newId } from "@/server/db/helpers/base-column";
import { NotFoundError } from "@/server/db/helpers/errors";
import { devicePlatformValues } from "@/server/db/schema";
import { getAccountOverview } from "@/server/services/account";
import { getBillingOverview } from "@/server/services/billing";
import { getSheetForStudio, listSheets } from "@/server/services/contact-sheet";
import {
  getCurrentPhotographer,
  getCurrentPhotographerOnboarding,
} from "@/server/services/photographer";
import { getPhotographerGrowthOverview } from "@/server/services/photographer-event";
import { getRankingTips } from "@/server/services/photographer-ranking";
import { getPortfolioUploadsByUserId } from "@/server/services/photographer-upload";
import { getProjectReview, listStudioReviews } from "@/server/services/reviews";
import { getSpecialityFormOptions } from "@/server/services/speciality";
import {
  dashboardRangeValues,
  ensureStudioForPhotographer,
  getProject,
  getScheduleData,
  getScheduledEvents,
  getStudioDashboard,
  listEnquiries,
  listMembers,
  listProjects,
  requireStudioAccess,
  resolveStudioAccess,
} from "@/server/services/studio";
import { getStudioAvailability } from "@/server/services/studio-availability";
import {
  type DeliverySort,
  getDelivery,
  getDeliveryForProject,
  listDeliveries,
  listProjectsWithoutDelivery,
} from "@/server/services/studio-delivery";
import {
  getLinkedProfiles,
  listMyInvites,
} from "@/server/services/studio-invites";
import {
  getInvoiceSummary,
  listInvoices,
} from "@/server/services/studio-invoices";
import {
  analyticsRangeValues,
  ensureLandingPage,
  getLeadAnalytics,
  isAcceptingEnquiries,
} from "@/server/services/studio-leads";
import {
  getDataOverview,
  getFinanceOverview,
  getProjectFinance,
  getQuotation,
  getQuoteSettings,
  listClientRequests,
  listQuotations,
  listTasks,
  listTransactions,
} from "@/server/services/studio-ops";
import {
  countDueFollowUps,
  countFollowUpStates,
  getFollowUpsInRange,
} from "@/server/services/studio-pipeline";
import { getStudioServices } from "@/server/services/studio-services";
import {
  getEnquiryQuoteSummaries,
  getFollowUpClients,
  getProjectNames,
  getProjectPicker,
  getQuotationTotals,
  getStudioRating,
  getStudioShell,
  getTeamAccessRows,
} from "@/server/services/studio-views";
import { idValueSchema } from "@/zod/helpers/base-schema";
import {
  enquirySourceValues,
  enquiryStatusValues,
  memberTypeValues,
  projectStatusValues,
  requestCategoryValues,
  taskStatusValues,
  taskTypeValues,
  transactionKindValues,
} from "@/zod/schema/studio";
import { deliveryStatusValues } from "@/zod/schema/studio-delivery";
import { invoiceDisplayStatusValues } from "@/zod/schema/studio-invoice";
import { fail, json } from "./studio";

/**
 * Read API for the Android app: one GET per Studio screen, built from the
 * same services the web pages use. Writes go through the existing /studio
 * routes. The app signs in with a bearer token and picks the studio with
 * the X-P4U-Studio header.
 */

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const PAGE = 30;
const MAX_LIST = 500;
const deliverySortValues: DeliverySort[] = ["updated", "name", "created"];

type MobileContext = Context<ApiAuthEnv>;

/** A query value if it is one of `values`. */
function pick<T extends string>(
  values: readonly T[],
  raw: string | undefined,
): T | undefined {
  return values.find((value) => value === raw);
}

function text(c: MobileContext, key: string) {
  const value = c.req.query(key)?.trim();
  return value ? value.slice(0, 200) : undefined;
}

function limit(c: MobileContext) {
  const raw = Number.parseInt(c.req.query("limit") ?? "", 10);
  if (!Number.isFinite(raw) || raw <= 0) return PAGE;
  return Math.min(MAX_LIST, raw);
}

/** [from, to) date keys from the query, at most `maxDays` apart. */
function dateRange(c: MobileContext, maxDays = 92) {
  const today = todayKey();
  const from = DATE_KEY.test(c.req.query("from") ?? "")
    ? (c.req.query("from") as string)
    : today;
  const wanted = DATE_KEY.test(c.req.query("to") ?? "")
    ? (c.req.query("to") as string)
    : addDays(from, 7);
  const cap = addDays(from, maxDays);
  const to = wanted > cap ? cap : wanted <= from ? addDays(from, 1) : wanted;
  return { from, to };
}

/** Runs a handler with the user and their access; errors become JSON. */
function read<T>(
  permission: StudioPermission,
  handler: (args: {
    c: MobileContext;
    userId: string;
    access: Awaited<ReturnType<typeof requireStudioAccess>>;
  }) => Promise<T>,
) {
  return async (c: MobileContext) => {
    try {
      const userId = getRequiredUser(c).id;
      const access = await requireStudioAccess(userId, permission);
      return c.json((await handler({ c, userId, access })) as object, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  };
}

const idParam = zValidator("param", z.object({ id: idValueSchema }));

const deviceInput = z.object({
  token: z.string().trim().min(20).max(4096),
  platform: z.enum(devicePlatformValues),
  appVersion: z.string().trim().max(40).nullable().optional(),
});

export const mobileRouter = new Hono<ApiAuthEnv>()
  .use("*", requireAuth)

  // -------------------------------------------------------------------------
  // Session, shell and devices
  // -------------------------------------------------------------------------

  /** Who is signed in, the active studio, what they can open, badges. */
  .get("/me", async (c) => {
    try {
      const user = getRequiredUser(c);
      const access = await resolveStudioAccess(user.id);
      const shell = access ? await getStudioShell(user.id, access) : null;
      return c.json(
        {
          user: {
            id: user.id,
            name: user.name,
            email: user.email,
            image: user.image ?? null,
            role: user.role ?? null,
            phoneNumber:
              (user as { phoneNumber?: string | null }).phoneNumber ?? null,
          },
          studio: access
            ? {
                id: access.studio.id,
                name: access.studio.name,
                kind: access.studio.kind,
                phone: access.studio.phone,
                city: access.studio.city,
                acceptingEnquiries: isAcceptingEnquiries(access.studio),
              }
            : null,
          role: access?.role ?? null,
          isOwnStudio: access?.isOwnStudio ?? false,
          memberId: access?.member?.id ?? null,
          permissions: access
            ? studioPermissions.filter((p) => studioCan(access.role, p))
            : [],
          home: access ? studioHomeFor(access.role) : "/studio/onboarding",
          badges: shell?.badges ?? { requests: 0, followUps: 0 },
          studios: shell?.studios ?? [],
          listing: shell?.listing ?? null,
          // Raised to force an app update when the API changes shape.
          minAppVersion: "1.0.0",
        },
        200,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  })

  /**
   * First open after sign-in: creates the studio for a photographer who has
   * none yet (the web does this as a side effect of opening /studio).
   */
  .post("/bootstrap", async (c) => {
    try {
      const user = getRequiredUser(c);
      let access = await resolveStudioAccess(user.id);
      if (!access) {
        const created = await ensureStudioForPhotographer(user.id);
        if (created) {
          access = {
            studio: created,
            role: "owner",
            member: null,
            isOwnStudio: true,
          };
        }
      }
      return c.json(
        { hasStudio: !!access, studioId: access?.studio.id ?? null },
        200,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  })

  /** Registers this install's FCM token for the signed-in user. */
  .put("/devices", json(deviceInput), async (c) => {
    try {
      const user = getRequiredUser(c);
      const { token, platform, appVersion } = c.req.valid("json");
      const now = new Date();
      // The token is unique: signing in as someone else moves it over.
      await collections.userDevice.updateOne(
        { token },
        {
          $set: {
            userId: user.id,
            platform,
            appVersion: appVersion ?? null,
            lastSeenAt: now,
            updatedAt: now,
          },
          $setOnInsert: { _id: newId(), token, createdAt: now },
        },
        { upsert: true },
      );
      return c.json({ ok: true }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })

  /** Forgets a token on sign-out (only the caller's own). */
  .delete(
    "/devices",
    json(z.object({ token: z.string().trim().min(1).max(4096) })),
    async (c) => {
      try {
        const user = getRequiredUser(c);
        await collections.userDevice.deleteOne({
          token: c.req.valid("json").token,
          userId: user.id,
        });
        return c.json({ ok: true }, 200);
      } catch (error) {
        return c.json(...fail(error));
      }
    },
  )

  /** Studio invites from other photographers (any account). */
  .get("/invites", async (c) => {
    try {
      return c.json(await listMyInvites(getRequiredUser(c).id), 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })

  // -------------------------------------------------------------------------
  // Business (owner and manager)
  // -------------------------------------------------------------------------

  .get(
    "/dashboard",
    read("studio.manage", async ({ c, userId, access }) => {
      const range =
        pick(dashboardRangeValues, c.req.query("range")) ?? "this_month";
      const [data, members, photographer] = await Promise.all([
        getStudioDashboard(access.studio, range),
        listMembers(userId),
        getCurrentPhotographer(c.req.raw.headers),
      ]);
      return {
        ...data,
        members: members.map(({ id, name }) => ({ id, name })),
        showInsights:
          !!photographer &&
          (photographer.status === "approved" || photographer.isPublished),
      };
    }),
  )

  .get(
    "/enquiries",
    read("studio.manage", async ({ c, userId, access }) => {
      const { studio } = access;
      const [members, enquiries, statusCounts] = await Promise.all([
        listMembers(userId),
        listEnquiries(userId, {
          q: text(c, "q"),
          status: pick(enquiryStatusValues, c.req.query("status")),
          source: pick(enquirySourceValues, c.req.query("source")),
          assignedTo: text(c, "assignedTo"),
          limit: limit(c),
        }),
        studioEnquiryDal.countByStatus(studio.id),
      ]);
      const quotes = await getEnquiryQuoteSummaries(
        studio.id,
        enquiries.map((enquiry) => enquiry.id),
      );
      return {
        enquiries,
        quotes: Object.fromEntries(quotes),
        counts: Object.fromEntries(
          enquiryStatusValues.map((value) => [value, statusCounts[value] ?? 0]),
        ),
        members: members.map(({ id, name }) => ({ id, name })),
        acceptingEnquiries: isAcceptingEnquiries(studio),
        quoteSettings: getQuoteSettings(studio),
        quoteTemplates: studio.quoteTemplates ?? [],
      };
    }),
  )

  .get(
    "/enquiries/landing-page",
    read("studio.manage", async ({ access }) => ({
      page: await ensureLandingPage(access.studio),
      studioName: access.studio.name,
      studioPhone: access.studio.phone,
      acceptingEnquiries: isAcceptingEnquiries(access.studio),
    })),
  )

  .get(
    "/enquiries/analytics",
    read("studio.manage", async ({ c, access }) => {
      const range = pick(analyticsRangeValues, c.req.query("range")) ?? "30";
      return { ...(await getLeadAnalytics(access.studio, range)), range };
    }),
  )

  .get(
    "/enquiries/:id",
    idParam,
    read("studio.manage", async ({ c, access }) => {
      const id = c.req.param("id") as string;
      const enquiry = await studioEnquiryDal.get(access.studio.id, id);
      if (!enquiry) throw new NotFoundError("Enquiry not found.");
      const quotes = await getEnquiryQuoteSummaries(access.studio.id, [id]);
      return { enquiry, quotes: quotes.get(id) ?? [] };
    }),
  )

  .get(
    "/follow-ups",
    read("studio.manage", async ({ c, access }) => {
      const { from, to } = dateRange(c, 62);
      const [due, clients, data] = await Promise.all([
        countDueFollowUps(access.studio.id),
        getFollowUpClients(access.studio.id),
        getFollowUpsInRange(access.studio, from, to),
      ]);
      return {
        from,
        to,
        due,
        clients,
        ...data,
        counts: countFollowUpStates(data.items),
      };
    }),
  )

  .get(
    "/quotations",
    read("studio.manage", async ({ c, access }) => {
      const [quotations, totals] = await Promise.all([
        listQuotations(access.studio.id, undefined, limit(c)),
        getQuotationTotals(access.studio.id),
      ]);
      return { quotations, totals };
    }),
  )

  .get(
    "/quote-settings",
    read("studio.manage", async ({ access }) => ({
      settings: getQuoteSettings(access.studio),
      templates: access.studio.quoteTemplates ?? [],
      packages: access.studio.packages ?? [],
    })),
  )

  .get(
    "/quotations/:id",
    idParam,
    read("studio.manage", async ({ c, userId, access }) => {
      const quotation = await getQuotation(userId, c.req.param("id") as string);
      if (!quotation) throw new NotFoundError("Quotation not found.");
      return {
        quotation,
        studioName: access.studio.name,
        settings: getQuoteSettings(access.studio),
      };
    }),
  )

  .get(
    "/projects",
    read("projects.view", async ({ c, userId }) => {
      const { projects, counts } = await listProjects(userId, {
        q: text(c, "q"),
        status: pick(projectStatusValues, c.req.query("status")),
        limit: limit(c),
      });
      return { projects, counts };
    }),
  )

  .get(
    "/projects/:id",
    idParam,
    read("studio.manage", async ({ c, userId, access }) => {
      const { studio } = access;
      const project = await getProject(userId, c.req.param("id") as string);
      if (!project) throw new NotFoundError("Project not found.");
      const dateKeys = project.events.map((event) => dateToKey(event.date));
      const [
        members,
        sameDayEvents,
        finance,
        openRequests,
        delivery,
        invoices,
        review,
      ] = await Promise.all([
        listMembers(userId),
        dateKeys.length
          ? getScheduledEvents(
              studio.id,
              dateKeys[0],
              addDays(dateKeys[dateKeys.length - 1], 1),
            )
          : Promise.resolve([]),
        getProjectFinance(studio.id, project.id),
        listClientRequests(studio.id, { status: "open" }).then((rows) =>
          rows.filter((row) => row.projectId === project.id),
        ),
        getDeliveryForProject(studio.id, project.id),
        listInvoices(studio.id, { projectId: project.id }),
        getProjectReview(studio.id, project.id),
      ]);

      // eventId -> memberId -> other events they already work that day.
      const busy: Record<string, Record<string, string[]>> = {};
      for (const event of project.events) {
        const key = dateToKey(event.date);
        const forEvent: Record<string, string[]> = {};
        for (const other of sameDayEvents) {
          if (other.id === event.id || other.dateKey !== key) continue;
          for (const crew of other.crew) {
            const label =
              other.projectId === project.id
                ? other.name
                : `${other.projectName} (${other.name})`;
            forEvent[crew.memberId] = [
              ...(forEvent[crew.memberId] ?? []),
              label,
            ];
          }
        }
        busy[event.id] = forEvent;
      }

      const invoiceSettings =
        studio.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS;
      return {
        project,
        members,
        busy,
        finance,
        openRequests: openRequests.length,
        delivery: delivery
          ? { id: delivery.id, slug: delivery.slug, status: delivery.status }
          : null,
        invoices,
        review,
        studio: {
          name: studio.name,
          packages: studio.packages ?? [],
          contractTemplate: studio.contractTemplate ?? null,
          paymentSplits:
            studio.paymentSettings?.splits ?? DEFAULT_SPLIT_TEMPLATE,
          paymentModes: studio.paymentSettings?.modes ?? DEFAULT_PAYMENT_MODES,
          invoiceDueIn: invoiceSettings.dueIn,
          paymentDetails: {
            ready: hasPaymentDetails(invoiceSettings),
            upiId: invoiceSettings.upiId ?? null,
            upiName: invoiceSettings.upiName ?? null,
            upiQrUrl: invoiceSettings.upiQrUrl ?? null,
            bankDetails: invoiceSettings.bankDetails ?? null,
          },
        },
      };
    }),
  )

  .get(
    "/requests",
    read("studio.manage", async ({ c, userId, access }) => {
      const status = c.req.query("status") === "done" ? "done" : "open";
      const category = pick(requestCategoryValues, c.req.query("category"));
      const [members, { projects }, requests, open] = await Promise.all([
        listMembers(userId),
        listProjects(userId, {}),
        listClientRequests(access.studio.id, { status, category }),
        collections.studioClientRequest.countDocuments({
          studioId: access.studio.id,
          status: "open",
        }),
      ]);
      return {
        status,
        requests,
        openCount: open,
        members: members.map(({ id, name }) => ({ id, name })),
        projects: projects.map(
          ({ id, name, clientName, clientPhone, status }) => ({
            id,
            name,
            clientName,
            clientPhone,
            status,
          }),
        ),
      };
    }),
  )

  .get(
    "/invoices",
    read("studio.manage", async ({ c, access }) => {
      const raw = c.req.query("status");
      const status =
        raw === "unpaid" ? "unpaid" : pick(invoiceDisplayStatusValues, raw);
      const [invoices, summary] = await Promise.all([
        listInvoices(access.studio.id, { status, limit: limit(c) }),
        getInvoiceSummary(access.studio.id),
      ]);
      const invoiceSettings =
        access.studio.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS;
      return {
        invoices,
        summary,
        projectNames: await getProjectNames(
          access.studio.id,
          invoices.flatMap((invoice) =>
            invoice.projectId ? [invoice.projectId] : [],
          ),
        ),
        paymentDetailsReady: hasPaymentDetails(invoiceSettings),
      };
    }),
  )

  .get(
    "/finance",
    read("studio.manage", async ({ c, userId, access }) => {
      const [overview, members, transactions] = await Promise.all([
        getFinanceOverview(access.studio),
        listMembers(userId),
        listTransactions(access.studio.id, {
          kind: pick(transactionKindValues, c.req.query("kind")),
          limit: limit(c),
        }),
      ]);
      return {
        overview,
        transactions,
        members: members.map(({ id, name }) => ({ id, name })),
        paymentModes:
          access.studio.paymentSettings?.modes ?? DEFAULT_PAYMENT_MODES,
      };
    }),
  )

  .get(
    "/reviews",
    read("studio.manage", async ({ access }) => {
      const [reviews, rating] = await Promise.all([
        listStudioReviews(access.studio.id),
        getStudioRating(access.studio),
      ]);
      return { reviews, rating };
    }),
  )

  // -------------------------------------------------------------------------
  // Production (editors too)
  // -------------------------------------------------------------------------

  .get(
    "/tasks",
    read("production.manage", async ({ c, userId, access }) => {
      const [members, { projects }, tasks] = await Promise.all([
        listMembers(userId),
        listProjects(userId, {}),
        listTasks(access.studio.id, {
          q: text(c, "q"),
          status: pick(taskStatusValues, c.req.query("status")),
          type: pick(taskTypeValues, c.req.query("type")),
          assignedTo: text(c, "assignedTo"),
          projectId: text(c, "projectId"),
        }),
      ]);
      return {
        tasks,
        canOpenProjects: studioCan(access.role, "studio.manage"),
        members: members.map(({ id, name }) => ({ id, name })),
        projects: projects
          .filter((project) => project.status !== "archived")
          .map(({ id, name }) => ({ id, name })),
      };
    }),
  )

  .get(
    "/deliveries",
    read("production.manage", async ({ c, userId }) => {
      const [{ deliveries, counts }, freeProjects] = await Promise.all([
        listDeliveries(userId, {
          q: text(c, "q"),
          status: pick(deliveryStatusValues, c.req.query("status")),
          sort: pick(deliverySortValues, c.req.query("sort")) ?? "updated",
        }),
        listProjectsWithoutDelivery(userId),
      ]);
      return { deliveries, counts, freeProjects };
    }),
  )

  .get(
    "/deliveries/:id",
    idParam,
    read("production.manage", async ({ c, userId, access }) => {
      const delivery = await getDelivery(userId, c.req.param("id") as string);
      const project = await collections.studioProject.findOne(
        { _id: delivery.projectId, studioId: access.studio.id },
        { projection: { name: 1 } },
      );
      return { delivery, projectName: project?.name ?? null };
    }),
  )

  .get(
    "/contact-sheets",
    read("production.manage", async ({ userId, access }) => {
      const [{ sheets, entitlements, usage }, projects] = await Promise.all([
        listSheets(userId),
        getProjectPicker(access.studio.id),
      ]);
      return { sheets, entitlements, usage, projects };
    }),
  )

  .get(
    "/contact-sheets/:id",
    idParam,
    read("production.manage", async ({ c, userId }) =>
      getSheetForStudio(userId, c.req.param("id") as string),
    ),
  )

  // -------------------------------------------------------------------------
  // Schedule and data (crew too)
  // -------------------------------------------------------------------------

  .get(
    "/schedule",
    read("schedule.view", async ({ c, userId, access }) => {
      const { from, to } = dateRange(c, 45);
      const [schedule, availability] = await Promise.all([
        getScheduleData(userId, from, to),
        getStudioAvailability(access.studio.id),
      ]);
      return { from, to, ...schedule, availability };
    }),
  )

  .get(
    "/data",
    read("data.manage", async ({ access }) => ({
      canOpenProjects: studioCan(access.role, "studio.manage"),
      ...(await getDataOverview(
        access.studio,
        access.role === "editor" || access.role === "crew"
          ? (access.member?.id ?? null)
          : undefined,
      )),
    })),
  )

  // -------------------------------------------------------------------------
  // Owner: team, billing, settings
  // -------------------------------------------------------------------------

  .get(
    "/team",
    read("team.manage", async ({ c, userId, access }) => {
      const today = todayKey();
      const type = pick(memberTypeValues, c.req.query("type"));
      const [members, upcoming] = await Promise.all([
        listMembers(userId),
        getScheduledEvents(access.studio.id, today, addDays(today, 60)),
      ]);
      const profiles = await getLinkedProfiles(
        members.flatMap((m) =>
          m.p4uPhotographerId ? [m.p4uPhotographerId] : [],
        ),
      );
      const bookings: Record<string, number> = {};
      for (const event of upcoming) {
        for (const crew of event.crew) {
          bookings[crew.memberId] = (bookings[crew.memberId] ?? 0) + 1;
        }
      }
      return {
        members: type ? members.filter((m) => m.type === type) : members,
        counts: Object.fromEntries([
          ["all", members.length],
          ...memberTypeValues.map((value) => [
            value,
            members.filter((m) => m.type === value).length,
          ]),
        ]),
        pendingInvites: members.filter((m) => m.inviteStatus === "invited")
          .length,
        bookings,
        profiles: Object.fromEntries(profiles),
      };
    }),
  )

  .get(
    "/billing",
    read("billing.manage", async ({ access }) =>
      getBillingOverview(access.studio.id),
    ),
  )

  .get(
    "/settings",
    read("settings.manage", async ({ c, userId, access }) => {
      const { studio } = access;
      const [services, teamAccess, account] = await Promise.all([
        getStudioServices(userId),
        getTeamAccessRows(studio.id),
        getAccountOverview(c.req.raw.headers),
      ]);
      return {
        workspace: {
          name: studio.name,
          kind: studio.kind,
          phone: studio.phone,
          city: studio.city,
          notifyEmail: studio.notifyOn?.email !== false,
        },
        services,
        packages: studio.packages ?? [],
        paymentSplits: studio.paymentSettings?.splits ?? DEFAULT_SPLIT_TEMPLATE,
        paymentModes: studio.paymentSettings?.modes ?? DEFAULT_PAYMENT_MODES,
        invoice: studio.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS,
        quoteSettings: getQuoteSettings(studio),
        contractTemplate: studio.contractTemplate ?? null,
        teamAccess,
        account,
      };
    }),
  )

  // -------------------------------------------------------------------------
  // P4U profile (any signed-in photographer; not studio-scoped)
  // -------------------------------------------------------------------------

  .get("/profile", async (c) => {
    try {
      const user = getRequiredUser(c);
      const headers = c.req.raw.headers;
      const [photographer, onboarding, specialities, portfolio] =
        await Promise.all([
          getCurrentPhotographer(headers),
          getCurrentPhotographerOnboarding(headers),
          getSpecialityFormOptions(),
          // No listing yet means no portfolio, not an error.
          getPortfolioUploadsByUserId(user.id).catch((error: unknown) => {
            if (error instanceof NotFoundError) return [];
            throw error;
          }),
        ]);
      return c.json({ photographer, onboarding, specialities, portfolio }, 200);
    } catch (error) {
      return c.json(...fail(error));
    }
  })

  .get("/profile/insights", async (c) => {
    try {
      const photographer = await getCurrentPhotographer(c.req.raw.headers);
      if (
        !photographer ||
        (photographer.status !== "approved" && !photographer.isPublished)
      ) {
        throw new NotFoundError("Your profile isn't live yet.");
      }
      const { range } = getDashboardOverviewRangeFilters({
        range: c.req.query("range"),
      });
      const [overview, tips] = await Promise.all([
        getPhotographerGrowthOverview(photographer.id, range),
        photographer.isPublished ? getRankingTips(photographer.id) : null,
      ]);
      return c.json(
        {
          range,
          publicSlug: photographer.isPublished ? photographer.slug : null,
          overview,
          tips,
        },
        200,
      );
    } catch (error) {
      return c.json(...fail(error));
    }
  });
