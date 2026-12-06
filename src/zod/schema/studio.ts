import z from "zod";
import { normalizePhoneNumber } from "@/lib/phone";
import { studioAccessLevelValues } from "@/lib/studio-permissions";
import { idValueSchema, requiredTextSchema } from "@/zod/helpers";

/**
 * P4U Studio - the operations workspace (CRM) for photographers and studios.
 * Every enum here is shared by the Mongo validators, the Hono routes and the
 * UI labels in `@/lib/studio`.
 */

export const studioKindValues = ["solo", "studio"] as const;

export const memberRoleValues = [
  "photographer",
  "cinematographer",
  "editor",
  "assistant",
  "drone_operator",
  "album_designer",
  "other",
] as const;

export const memberTypeValues = ["in_house", "freelancer"] as const;

export const enquirySourceValues = [
  "p4u",
  "instagram",
  "facebook",
  "whatsapp",
  "google",
  "referral",
  "website",
  "walk_in",
  "other",
] as const;

/** How the lead reached the studio (the source says where it came from). */
export const enquiryChannelValues = [
  "manual",
  "p4u_profile",
  "landing_page",
  "p4u_call",
] as const;

export const enquiryStatusValues = [
  "new",
  "proposal_sent",
  "following_up",
  "booked",
  "lost",
] as const;

export const shootTypeValues = [
  "wedding",
  "pre_wedding",
  "engagement",
  "birthday",
  "maternity",
  "baby",
  "corporate",
  "portrait",
  "product",
  "fashion",
  "other",
] as const;

export const projectStatusValues = ["active", "completed", "archived"] as const;

/** Set by the server: shared → opened on the portal → signed. */
export const contractStatusValues = [
  "pending",
  "sent",
  "viewed",
  "accepted",
] as const;

export type StudioKind = (typeof studioKindValues)[number];
export type MemberRole = (typeof memberRoleValues)[number];
export type MemberType = (typeof memberTypeValues)[number];
export type EnquirySource = (typeof enquirySourceValues)[number];
export type EnquiryChannel = (typeof enquiryChannelValues)[number];
export type EnquiryStatus = (typeof enquiryStatusValues)[number];
export type ShootType = (typeof shootTypeValues)[number];
export type ProjectStatus = (typeof projectStatusValues)[number];
export type ContractStatus = (typeof contractStatusValues)[number];

const DATE_KEY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Optional free text: blank and missing both become `null`. */
export function optionalText(max = 500) {
  return z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);
}

const optionalEmailSchema = z
  .union([z.literal(""), z.email("Please enter a valid email address")])
  .nullish()
  .transform((value) => (value ? value.toLowerCase() : null));

/** Calendar day as `YYYY-MM-DD` (stored as UTC midnight). */
export const dateKeySchema = z
  .string()
  .regex(DATE_KEY_PATTERN, "Please pick a valid date");

const optionalDateKeySchema = z
  .union([z.literal(""), dateKeySchema])
  .nullish()
  .transform((value) => value || null);

const optionalTimeSchema = z
  .union([z.literal(""), z.string().regex(TIME_PATTERN, "Use HH:MM time")])
  .nullish()
  .transform((value) => value || null);

const optionalAmountSchema = z
  .number()
  .int()
  .min(0)
  .max(10_000_000_000)
  .nullish()
  .transform((value) => value ?? null);

export const studioInputSchema = z.object({
  name: requiredTextSchema("Studio name").max(120),
  kind: z.enum(studioKindValues),
  phone: optionalText(30),
  city: optionalText(80),
});

// ---------------------------------------------------------------------------
// Services (Settings -> Services)
// ---------------------------------------------------------------------------

const servicePriceSchema = z.number().int().min(0).max(100_000_000);

/**
 * A studio's own service, always listed under one platform category so it
 * shows up in that category's search filter on Photographers4U.
 */
export const customServiceSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{6,40}$/i),
  name: requiredTextSchema("Service name").max(80),
  /** Platform category (`app_speciality._id`) it's listed under. */
  specialityId: idValueSchema,
  startingPrice: servicePriceSchema.nullable(),
  showOnProfile: z.boolean(),
});

export const studioServicesInputSchema = z.object({
  /** Platform categories offered, each with a starting price. */
  categories: z
    .array(
      z.object({
        specialityId: idValueSchema,
        startingPrice: servicePriceSchema,
      }),
    )
    .max(60),
  customServices: z.array(customServiceSchema).max(50),
});

export type CustomService = z.infer<typeof customServiceSchema>;
export type StudioServicesInput = z.infer<typeof studioServicesInputSchema>;

/** Invites to Photographers4U photographers to join a studio's team. */
export const memberInviteStatusValues = [
  "invited",
  "accepted",
  "declined",
] as const;
export type MemberInviteStatus = (typeof memberInviteStatusValues)[number];

export const memberInviteInputSchema = z.object({
  photographerId: idValueSchema,
  role: z.enum(memberRoleValues),
  type: z.enum(memberTypeValues),
});

export const p4uPhotographerSearchSchema = z.object({
  q: z.string().trim().min(2, "Type at least 2 letters").max(60),
});

export const memberInviteResponseSchema = z.object({
  accept: z.boolean(),
});

export const memberInputSchema = z.object({
  name: requiredTextSchema("Name").max(120),
  role: z.enum(memberRoleValues),
  type: z.enum(memberTypeValues),
  phone: optionalText(30),
  email: optionalEmailSchema,
  dayRate: optionalAmountSchema,
});

export const enquiryInputSchema = z.object({
  name: requiredTextSchema("Name").max(120),
  contact: requiredTextSchema("Contact").max(120),
  email: optionalEmailSchema,
  receivedOn: dateKeySchema,
  shootType: z
    .enum(shootTypeValues)
    .nullish()
    .transform((v) => v ?? null),
  eventDate: optionalDateKeySchema,
  venue: optionalText(200),
  budget: optionalAmountSchema,
  guests: z
    .number()
    .int()
    .min(0)
    .max(100_000)
    .nullish()
    .transform((value) => value ?? null),
  source: z.enum(enquirySourceValues),
  status: z.enum(enquiryStatusValues),
  assignedTo: idValueSchema.nullish().transform((value) => value ?? null),
  notes: optionalText(2000),
});

export const enquiryAvailabilityInputSchema = z.object({
  acceptingEnquiries: z.boolean(),
});

export const enquiryStatusInputSchema = z.object({
  status: z.enum(enquiryStatusValues),
});

// ---------------------------------------------------------------------------
// Enquiry pipeline: quick quote -> follow-ups -> booked
// ---------------------------------------------------------------------------

/** How the photographer plans to reach the client for a follow-up. */
export const followUpModeValues = [
  "call",
  "whatsapp",
  "meeting",
  "email",
] as const;

/**
 * scheduled = still to do, done = follow-up taken, missed = marked as not
 * taken. A scheduled follow-up past its day shows as overdue.
 */
export const followUpStatusValues = ["scheduled", "done", "missed"] as const;

export type FollowUpMode = (typeof followUpModeValues)[number];
export type FollowUpStatus = (typeof followUpStatusValues)[number];

export const followUpInputSchema = z.object({
  date: dateKeySchema,
  time: optionalTimeSchema,
  mode: z.enum(followUpModeValues),
  note: optionalText(500),
});

/** Records how a follow-up went, optionally booking the next one. */
export const followUpResultInputSchema = z.object({
  status: z.enum(["done", "missed"]),
  outcome: optionalText(1000),
  next: followUpInputSchema.nullish().transform((value) => value ?? null),
  /** Close the lead in the same step. */
  closeAs: z
    .enum(["booked", "lost"])
    .nullish()
    .transform((value) => value ?? null),
});

export const quickQuoteInputSchema = z.object({
  items: z
    .array(
      z.object({
        description: requiredTextSchema("Line item").max(200),
        quantity: z.number().int().min(1).max(1000),
        unitPrice: z.number().int().min(0).max(1_000_000_000),
      }),
    )
    .min(1, "Add at least one line item")
    .max(60),
  discount: z.number().int().min(0).max(1_000_000_000),
  taxPercent: z.number().min(0).max(28),
  /** Schedules the first follow-up when set. */
  followUpOn: optionalDateKeySchema,
  /** Also saves these lines as a reusable template under this name. */
  saveAsTemplate: optionalText(80),
});

export const enquiryBookInputSchema = z.object({
  totalValue: optionalAmountSchema,
  eventDate: optionalDateKeySchema,
  /** Advance received at booking, recorded as a payment. */
  advance: optionalAmountSchema,
  advanceMode: z
    .enum(["upi", "bank_transfer", "cash", "card", "cheque", "online", "other"])
    .nullish()
    .transform((value) => value ?? "upi"),
});

export type FollowUpInput = z.infer<typeof followUpInputSchema>;
export type FollowUpResultInput = z.infer<typeof followUpResultInputSchema>;
export type QuickQuoteInput = z.infer<typeof quickQuoteInputSchema>;
export type EnquiryBookInput = z.infer<typeof enquiryBookInputSchema>;

export const projectInputSchema = z.object({
  name: requiredTextSchema("Project name").max(160),
  type: z.enum(shootTypeValues),
  clientName: requiredTextSchema("Client name").max(120),
  clientPhone: optionalText(30),
  clientEmail: optionalEmailSchema,
  status: z.enum(projectStatusValues),
  totalValue: optionalAmountSchema,
  notes: optionalText(2000),
});

/** What a project promises to deliver (Deliverables tab). */
export const deliverableTypeValues = [
  "candid_photos",
  "traditional_photos",
  "cinematic_film",
  "traditional_video",
  "highlight_reel",
  "teaser",
  "reels",
  "album",
  "drone_footage",
  "raw_footage",
  "prints",
] as const;

export type DeliverableType = (typeof deliverableTypeValues)[number];

export const deliverableEditValues = ["edited", "unedited"] as const;
export type DeliverableEdit = (typeof deliverableEditValues)[number];

export const projectDeliverableSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{6,40}$/i),
  type: z.enum(deliverableTypeValues),
  /** null = unlimited. */
  quantity: z.number().int().min(1).max(100_000).nullable(),
  edit: z.enum(deliverableEditValues),
});

export const projectDeliverablesInputSchema = z.object({
  items: z.array(projectDeliverableSchema).max(50),
});

export type ProjectDeliverable = z.infer<typeof projectDeliverableSchema>;

export const PORTAL_PIN_PATTERN = /^\d{4}$/;

export const projectContractInputSchema = z.object({
  visible: z.boolean().optional(),
  requireSignature: z.boolean().optional(),
  terms: z.string().trim().max(10_000).nullable().optional(),
  pin: z
    .string()
    .regex(PORTAL_PIN_PATTERN, "The PIN must be 4 digits")
    .nullable()
    .optional(),
  /** Clears the client's signature so they sign the current terms again. */
  resetSignature: z.literal(true).optional(),
});

export type ProjectContractInput = z.infer<typeof projectContractInputSchema>;

export const portalUnlockInputSchema = z.object({
  pin: z.string().regex(PORTAL_PIN_PATTERN, "Enter the 4-digit PIN"),
});

export const portalSignInputSchema = z.object({
  name: requiredTextSchema("Your full name").max(120),
  agree: z.literal(true, "Please tick the box to agree"),
});

/** Who the client sees on their project (Team tab). Not crew assignment. */
export const projectTeamEntrySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{6,40}$/i),
  /** Studio roster member, or null for someone typed in by name. */
  memberId: idValueSchema.nullable(),
  name: requiredTextSchema("Name").max(80),
  role: z.string().trim().max(60),
});

export const projectTeamInputSchema = z.object({
  team: z.array(projectTeamEntrySchema).max(40),
});

export type ProjectTeamEntry = z.infer<typeof projectTeamEntrySchema>;

export const paymentSplitSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{6,40}$/i),
  label: requiredTextSchema("Split label").max(120),
  amount: z.number().int().min(0).max(1_000_000_000),
  dueDate: z
    .union([z.literal(""), dateKeySchema])
    .nullish()
    .transform((value) => value || null),
});

export const projectPaymentsInputSchema = z.object({
  totalValue: z.number().int().min(0).max(1_000_000_000).nullable().optional(),
  taxPercent: z.number().min(0).max(100).optional(),
  visible: z.boolean().optional(),
  splits: z.array(paymentSplitSchema).max(24).optional(),
});

export type PaymentSplit = z.infer<typeof paymentSplitSchema>;
export type ProjectPaymentsInput = z.infer<typeof projectPaymentsInputSchema>;

export const projectQuoteInputSchema = z.object({
  visible: z.boolean().optional(),
  /** A pasted link replaces the document; null removes it. */
  url: z
    .url({
      protocol: /^https?$/,
      message: "Enter a valid link starting with https://",
    })
    .max(1000)
    .nullable()
    .optional(),
});

/** Invite links look like https://chat.whatsapp.com/AbCdEf123... */
const WHATSAPP_GROUP_URL =
  /^https:\/\/chat\.whatsapp\.com\/(invite\/)?[A-Za-z0-9]{10,40}\/?$/;

export const projectWhatsappGroupInputSchema = z.object({
  url: z
    .string()
    .trim()
    .transform((value) =>
      value && !/^https?:\/\//i.test(value) ? `https://${value}` : value,
    )
    .refine((value) => !value || WHATSAPP_GROUP_URL.test(value), {
      message:
        "Paste a WhatsApp group invite link (https://chat.whatsapp.com/…)",
    })
    .transform((value) => value || null),
});

/** Crew slots planned per event on the Schedule tab. */
export const crewSlotValues = [
  "candid_photographer",
  "traditional_photographer",
  "cinematographer",
  "videographer",
  "drone",
  "assistant",
  "lightman",
] as const;

export type CrewSlot = (typeof crewSlotValues)[number];

/** Extras a photographer can add to an event. */
export const eventServiceValues = [
  "photo_booth",
  "booth_360",
  "live_streaming",
  "led_wall",
  "same_day_edit",
  "instant_prints",
  "reels",
  "album",
] as const;

export type EventService = (typeof eventServiceValues)[number];

const crewCountSchema = z.number().int().min(0).max(50);

// Fields added for the Schedule tab are optional (not nullish -> null), so
// older callers that don't send them leave the stored values alone.
export const projectEventInputSchema = z.object({
  name: requiredTextSchema("Event name").max(120),
  date: dateKeySchema,
  startTime: optionalTimeSchema,
  endTime: optionalTimeSchema,
  venue: optionalText(200),
  crewNeeded: crewCountSchema.optional(),
  guestCount: z.number().int().min(0).max(100_000).nullable().optional(),
  contactNumber: z.string().trim().max(30).nullable().optional(),
  mapsUrl: z
    .union([z.literal(""), z.url("Paste a valid Google Maps link")])
    .nullable()
    .optional(),
  crewSizes: z
    .partialRecord(z.enum(crewSlotValues), crewCountSchema)
    .optional(),
  services: z.array(z.enum(eventServiceValues)).max(20).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const projectEventCrewInputSchema = z.object({
  memberIds: z.array(idValueSchema).max(50),
});

export const studioIdParamSchema = z.object({ id: idValueSchema });

export const studioEventParamSchema = z.object({
  id: idValueSchema,
  eventId: idValueSchema,
});

export const studioFollowUpParamSchema = z.object({
  id: idValueSchema,
  followUpId: z.string().regex(/^[a-z0-9-]{6,40}$/i),
});

export type StudioInput = z.infer<typeof studioInputSchema>;
export type MemberInput = z.infer<typeof memberInputSchema>;
export type EnquiryInput = z.infer<typeof enquiryInputSchema>;
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type ProjectEventInput = z.infer<typeof projectEventInputSchema>;

/** A named set of deliverables + extras (Settings -> Packages). */
export const studioPackageSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{6,40}$/i),
  name: requiredTextSchema("Package name").max(80),
  deliverables: z.array(projectDeliverableSchema).max(30),
  services: z.array(z.enum(eventServiceValues)).max(20),
  /** Rupees; null = "ask for price". Older packages have none. */
  price: z.number().int().min(0).max(100_000_000).nullable().optional(),
  description: z.string().trim().max(300).nullable().optional(),
  /** Shown as a card on the public profile. */
  isPublic: z.boolean().optional(),
});

export const studioPackagesInputSchema = z.object({
  packages: z.array(studioPackageSchema).max(30),
});

export type StudioPackage = z.infer<typeof studioPackageSchema>;

// ---------------------------------------------------------------------------
// Finances
// ---------------------------------------------------------------------------

/** payment = money in from a client, payout = paid to crew, expense = other. */
export const transactionKindValues = ["payment", "expense", "payout"] as const;

export const paymentModeValues = [
  "upi",
  "bank_transfer",
  "cash",
  "card",
  "cheque",
  "online",
  "other",
] as const;

export const expenseCategoryValues = [
  "equipment",
  "travel",
  "food",
  "accommodation",
  "rent",
  "software",
  "marketing",
  "salaries",
  "printing",
  "other",
] as const;

export type TransactionKind = (typeof transactionKindValues)[number];
export type PaymentMode = (typeof paymentModeValues)[number];
export type ExpenseCategory = (typeof expenseCategoryValues)[number];

export const transactionInputSchema = z.object({
  kind: z.enum(transactionKindValues),
  projectId: idValueSchema.nullish().transform((value) => value ?? null),
  memberId: idValueSchema.nullish().transform((value) => value ?? null),
  category: z
    .enum(expenseCategoryValues)
    .nullish()
    .transform((value) => value ?? null),
  mode: z.enum(paymentModeValues),
  amount: z
    .number("Enter an amount")
    .int()
    .min(1, "Amount must be more than zero")
    .max(10_000_000_000),
  date: dateKeySchema,
  description: optionalText(300),
});

export type TransactionInput = z.infer<typeof transactionInputSchema>;

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

export const quotationStatusValues = [
  "draft",
  "sent",
  "accepted",
  "changes_requested",
  "declined",
  /** Replaced by a newer revision; the client can no longer accept it. */
  "superseded",
] as const;

export type QuotationStatus = (typeof quotationStatusValues)[number];

export const quotationItemSchema = z.object({
  description: requiredTextSchema("Line item").max(200),
  quantity: z.number().int().min(1).max(1000),
  unitPrice: z.number().int().min(0).max(1_000_000_000),
});

export const quotationInputSchema = z.object({
  title: requiredTextSchema("Title").max(160),
  clientName: requiredTextSchema("Client name").max(120),
  clientPhone: optionalText(30),
  clientEmail: optionalEmailSchema,
  shootType: z.enum(shootTypeValues),
  eventDate: optionalDateKeySchema,
  venue: optionalText(200),
  enquiryId: idValueSchema.nullish().transform((value) => value ?? null),
  items: z
    .array(quotationItemSchema)
    .min(1, "Add at least one line item")
    .max(60),
  discount: z.number().int().min(0).max(1_000_000_000),
  taxPercent: z.number().min(0).max(28),
  validUntil: dateKeySchema,
  paymentPolicy: optionalText(2000),
  terms: optionalText(4000),
});

export const quotationStatusInputSchema = z.object({
  // "superseded" is set by the server when a revision is sent, never by hand.
  status: z.enum(quotationStatusValues).exclude(["superseded"]),
});

export const rateCardItemSchema = z.object({
  name: requiredTextSchema("Service").max(120),
  unitPrice: z.number().int().min(0).max(1_000_000_000),
});

export const quoteSettingsInputSchema = z.object({
  validDays: z.number().int().min(1).max(365),
  taxPercent: z.number().min(0).max(28),
  paymentPolicy: optionalText(2000),
  terms: optionalText(4000),
  rateCard: z.array(rateCardItemSchema).max(60),
});

export const publicQuoteResponseSchema = z.object({
  action: z.enum(["accept", "changes", "decline"]),
  message: optionalText(1000),
});

export type QuotationItemInput = z.infer<typeof quotationItemSchema>;
export type QuotationInput = z.infer<typeof quotationInputSchema>;
export type QuoteSettingsInput = z.infer<typeof quoteSettingsInputSchema>;
export type PublicQuoteResponse = z.infer<typeof publicQuoteResponseSchema>;

// ---------------------------------------------------------------------------
// Post production
// ---------------------------------------------------------------------------

export const taskTypeValues = [
  "photos",
  "video",
  "album",
  "reel",
  "teaser",
  "other",
] as const;

export const taskStatusValues = [
  "not_started",
  "in_progress",
  "review",
  "done",
] as const;

export const taskPriorityValues = ["none", "low", "medium", "high"] as const;

export type TaskType = (typeof taskTypeValues)[number];
export type TaskStatus = (typeof taskStatusValues)[number];
export type TaskPriority = (typeof taskPriorityValues)[number];

export const taskInputSchema = z.object({
  projectId: idValueSchema.nullish().transform((value) => value ?? null),
  title: requiredTextSchema("Task").max(200),
  type: z.enum(taskTypeValues),
  assignedTo: idValueSchema.nullish().transform((value) => value ?? null),
  status: z.enum(taskStatusValues),
  priority: z.enum(taskPriorityValues),
  dueDate: optionalDateKeySchema,
  notes: optionalText(2000),
  /** Shown on the client portal. Defaults by type (see isTaskClientVisible). */
  clientVisible: z.boolean().optional(),
});

export const taskStatusInputSchema = z.object({
  status: z.enum(taskStatusValues),
});

export type TaskInput = z.infer<typeof taskInputSchema>;

// ---------------------------------------------------------------------------
// Client requests (from the client portal)
// ---------------------------------------------------------------------------

export const requestCategoryValues = [
  "photos",
  "video",
  "album",
  "other",
] as const;

export const requestStatusValues = ["open", "done"] as const;

export type RequestCategory = (typeof requestCategoryValues)[number];
export type RequestStatus = (typeof requestStatusValues)[number];

export const publicRequestInputSchema = z.object({
  category: z.enum(requestCategoryValues),
  message: requiredTextSchema("Message").max(1000),
});

export const clientRequestInputSchema = publicRequestInputSchema.extend({
  projectId: idValueSchema,
});

/** Only the keys present are changed. */
export const clientRequestUpdateSchema = z.object({
  status: z.enum(requestStatusValues).optional(),
  assignedTo: idValueSchema.nullable().optional(),
  remark: z
    .string()
    .trim()
    .max(1000)
    .nullable()
    .optional()
    .transform((value) => (value === "" ? null : value)),
});

export type ClientRequestUpdate = z.infer<typeof clientRequestUpdateSchema>;

export const portalTokenParamSchema = z.object({
  token: z.string().regex(/^[a-z0-9]{24}$/),
});

// ---------------------------------------------------------------------------
// Data backup
// ---------------------------------------------------------------------------

export const dataStatusValues = ["pending", "copied", "backed_up"] as const;

export type DataStatus = (typeof dataStatusValues)[number];

export const dataRecordInputSchema = z.object({
  projectId: idValueSchema,
  eventId: idValueSchema,
  memberId: idValueSchema,
  status: z.enum(dataStatusValues),
  primaryLocation: optionalText(200),
  backupLocation: optionalText(200),
  notes: optionalText(500),
});

export type DataRecordInput = z.infer<typeof dataRecordInputSchema>;

// ---------------------------------------------------------------------------
// Lead capture: landing page + public enquiry forms
// ---------------------------------------------------------------------------

export const LANDING_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export const landingFieldValues = [
  "email",
  "shootType",
  "eventDate",
  "venue",
  "guests",
  "budget",
  "message",
] as const;

export type LandingField = (typeof landingFieldValues)[number];

export const landingPageInputSchema = z.object({
  enabled: z.boolean(),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      LANDING_SLUG_PATTERN,
      "Use 3–40 lowercase letters, numbers or dashes",
    ),
  headline: requiredTextSchema("Headline").max(80),
  subtext: optionalText(240),
  buttonLabel: requiredTextSchema("Button label").max(40),
  thankYou: optionalText(240),
  coverUrl: z
    .union([z.literal(""), z.url()])
    .nullish()
    .transform((value) => value || null),
  fields: z.array(z.enum(landingFieldValues)).max(landingFieldValues.length),
  instagram: z
    .string()
    .trim()
    .nullish()
    .transform((value, ctx) => {
      if (!value) return null;
      const handle = parseInstagramHandle(value);
      if (!handle) {
        ctx.addIssue({
          code: "custom",
          message: "Enter your Instagram username, e.g. @yourstudio",
        });
        return z.NEVER;
      }
      return handle;
    }),
  whatsapp: optionalPhoneSchema("WhatsApp number"),
  phone: optionalPhoneSchema("Phone number"),
});

/** "@name", "name" or an instagram.com profile link -> "name". */
export function parseInstagramHandle(input: string): string | null {
  const handle = input
    .trim()
    .replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "")
    .replace(/^@/, "")
    .split(/[/?#]/)[0];
  return /^[A-Za-z0-9._]{1,30}$/.test(handle) ? handle.toLowerCase() : null;
}

function optionalPhoneSchema(label: string) {
  return z
    .string()
    .trim()
    .nullish()
    .transform((value, ctx) => {
      if (!value) return null;
      const e164 = normalizePhoneNumber(value);
      if (!e164) {
        ctx.addIssue({
          code: "custom",
          message: `${label} must be a valid 10-digit Indian mobile number`,
        });
        return z.NEVER;
      }
      return e164;
    });
}

export type LandingPageInput = z.infer<typeof landingPageInputSchema>;

/** Tracking tag from a link: `?src=instagram&c=diwali-offer`. */
const trackingTag = (max: number) =>
  z
    .string()
    .trim()
    .toLowerCase()
    .max(max)
    .regex(/^[a-z0-9_.-]*$/, "Invalid tracking tag")
    .nullish()
    .transform((value) => value || null);

export const publicEnquiryInputSchema = z.object({
  name: requiredTextSchema("Name").max(120),
  phone: requiredTextSchema("Phone").max(30),
  email: optionalEmailSchema,
  shootType: z
    .enum(shootTypeValues)
    .nullish()
    .transform((value) => value ?? null),
  eventDate: optionalDateKeySchema,
  venue: optionalText(200),
  guests: z
    .number()
    .int()
    .min(0)
    .max(100_000)
    .nullish()
    .transform((value) => value ?? null),
  budget: optionalAmountSchema,
  message: optionalText(1500),
  src: trackingTag(40),
  campaign: trackingTag(60),
  /**
   * Honeypot: humans never see or fill this. Deliberately not named after a
   * real field (e.g. "website") so browser/password-manager autofill skips it.
   */
  hpField: z.string().max(200).optional(),
});

export type PublicEnquiryInput = z.infer<typeof publicEnquiryInputSchema>;

export const landingVisitInputSchema = z.object({
  src: trackingTag(40),
  campaign: trackingTag(60),
});

export const landingSlugParamSchema = z.object({
  slug: z.string().regex(LANDING_SLUG_PATTERN),
});

export const photographerIdParamSchema = z.object({
  photographerId: idValueSchema,
});

// ---------------------------------------------------------------------------
// Payment & invoice settings (Settings -> Payment & invoice)
// ---------------------------------------------------------------------------

export const splitDueValues = ["before", "after", "custom"] as const;
export type SplitDue = (typeof splitDueValues)[number];

/** One default instalment; dates are relative to the first event day. */
export const splitTemplateSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{6,40}$/i),
  label: requiredTextSchema("Split name").max(120),
  percent: z.number().min(0).max(100),
  due: z.enum(splitDueValues),
  days: z.number().int().min(0).max(730),
});

export const paymentSettingsInputSchema = z.object({
  splits: z
    .array(splitTemplateSchema)
    .max(12)
    .refine(
      (splits) =>
        splits.length === 0 ||
        Math.abs(splits.reduce((sum, s) => sum + s.percent, 0) - 100) < 0.01,
      "Splits must add up to 100%",
    ),
  modes: z
    .array(z.enum(paymentModeValues))
    .min(1, "Keep at least one payment mode")
    .refine((modes) => new Set(modes).size === modes.length, "Duplicate mode"),
});

export const invoiceDueValues = [
  "custom",
  "on_receipt",
  "7",
  "15",
  "30",
] as const;
export type InvoiceDue = (typeof invoiceDueValues)[number];

export const invoiceSettingsInputSchema = z.object({
  prefix: z
    .string()
    .trim()
    .max(20)
    .regex(/^[A-Za-z0-9/_-]*$/, "Use letters, numbers, - / or _"),
  nextNumber: z.number().int().min(1).max(9_999_999),
  terms: optionalText(300),
  dueIn: z.enum(invoiceDueValues),
  gstNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(
      /^$|^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
      "Enter a valid 15-character GSTIN",
    )
    .transform((v) => v || null),
  bankDetails: optionalText(500),
  notes: optionalText(500),
  showAmountInWords: z.boolean(),
  /** UPI ID shown as a pay-by-QR on invoices (e.g. studio@okhdfcbank). */
  upiId: z
    .union([
      z.literal(""),
      z
        .string()
        .trim()
        .regex(
          /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/,
          "Enter a valid UPI ID, e.g. name@okhdfcbank",
        ),
    ])
    .nullish()
    .transform((v) => v || null),
  /** Name the client's UPI app shows when paying. */
  upiName: optionalText(80),
  /** Their own uploaded UPI QR; replaces the generated one on invoices. */
  upiQrUrl: z
    .union([z.literal(""), z.url().startsWith("https://")])
    .nullish()
    .transform((v) => v || null),
});

export type SplitTemplate = z.infer<typeof splitTemplateSchema>;
export type PaymentSettingsInput = z.infer<typeof paymentSettingsInputSchema>;
export type InvoiceSettings = z.infer<typeof invoiceSettingsInputSchema>;

/** Just how clients pay: asked for before the first invoice. */
export const paymentDetailsInputSchema = invoiceSettingsInputSchema
  .pick({ upiId: true, upiName: true, upiQrUrl: true, bankDetails: true })
  .refine(
    (value) => Boolean(value.upiId || value.upiQrUrl || value.bankDetails),
    "Add a UPI ID, a QR code or bank details so clients can pay you.",
  );

export type PaymentDetailsInput = z.infer<typeof paymentDetailsInputSchema>;

// ---------------------------------------------------------------------------
// Contract template (Settings -> Contract)
// ---------------------------------------------------------------------------

export const contractTemplateInputSchema = z.object({
  /** null resets to the standard contract. */
  sections: z
    .array(
      z.object({
        title: requiredTextSchema("Clause title").max(120),
        body: requiredTextSchema("Clause text").max(4000),
      }),
    )
    .min(1, "Keep at least one clause")
    .max(30, "Use at most 30 clauses")
    .nullable(),
});

export type ContractTemplateInput = z.infer<typeof contractTemplateInputSchema>;

export const notifySettingsInputSchema = z.object({
  email: z.boolean(),
});

export type NotifySettingsInput = z.infer<typeof notifySettingsInputSchema>;

/** Settings -> Team access: what one team member can open. */
export const memberAccessInputSchema = z.object({
  accessLevel: z.enum(studioAccessLevelValues),
});

export const activeStudioInputSchema = z.object({
  /** null = back to your own studio. */
  studioId: idValueSchema.nullable(),
});
