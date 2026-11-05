import z from "zod";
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

export const contractStatusValues = ["pending", "sent", "accepted"] as const;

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
function optionalText(max = 500) {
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

export const enquiryStatusInputSchema = z.object({
  status: z.enum(enquiryStatusValues),
});

export const projectInputSchema = z.object({
  name: requiredTextSchema("Project name").max(160),
  type: z.enum(shootTypeValues),
  clientName: requiredTextSchema("Client name").max(120),
  clientPhone: optionalText(30),
  clientEmail: optionalEmailSchema,
  status: z.enum(projectStatusValues),
  contractStatus: z.enum(contractStatusValues),
  totalValue: optionalAmountSchema,
  notes: optionalText(2000),
});

export const projectEventInputSchema = z.object({
  name: requiredTextSchema("Event name").max(120),
  date: dateKeySchema,
  startTime: optionalTimeSchema,
  endTime: optionalTimeSchema,
  venue: optionalText(200),
  crewNeeded: z.number().int().min(0).max(50),
});

export const projectEventCrewInputSchema = z.object({
  memberIds: z.array(idValueSchema).max(50),
});

export const studioIdParamSchema = z.object({ id: idValueSchema });

export const studioEventParamSchema = z.object({
  id: idValueSchema,
  eventId: idValueSchema,
});

export type StudioInput = z.infer<typeof studioInputSchema>;
export type MemberInput = z.infer<typeof memberInputSchema>;
export type EnquiryInput = z.infer<typeof enquiryInputSchema>;
export type ProjectInput = z.infer<typeof projectInputSchema>;
export type ProjectEventInput = z.infer<typeof projectEventInputSchema>;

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
  status: z.enum(quotationStatusValues),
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
});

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
  /** Honeypot: humans never see or fill this. */
  website: z.string().max(200).optional(),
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
