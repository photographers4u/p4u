import type { StudioAccessLevel } from "@/lib/studio-permissions";
import {
  type ContractStatus,
  type CrewSlot,
  type CustomService,
  contractStatusValues,
  type DataStatus,
  dataStatusValues,
  type EnquiryChannel,
  type EnquirySource,
  type EnquiryStatus,
  type EventService,
  type ExpenseCategory,
  enquiryChannelValues,
  enquirySourceValues,
  enquiryStatusValues,
  expenseCategoryValues,
  type FollowUpMode,
  type FollowUpStatus,
  type InvoiceSettings,
  type LandingField,
  type MemberInviteStatus,
  type MemberRole,
  type MemberType,
  memberRoleValues,
  memberTypeValues,
  type PaymentMode,
  type PaymentSplit,
  type ProjectDeliverable,
  type ProjectStatus,
  type ProjectTeamEntry,
  paymentModeValues,
  projectStatusValues,
  type QuotationStatus,
  quotationStatusValues,
  type RequestCategory,
  type RequestStatus,
  requestCategoryValues,
  requestStatusValues,
  type ShootType,
  type SplitTemplate,
  type StudioKind,
  type StudioPackage,
  shootTypeValues,
  studioKindValues,
  type TaskPriority,
  type TaskStatus,
  type TaskType,
  type TransactionKind,
  taskPriorityValues,
  taskStatusValues,
  taskTypeValues,
  transactionKindValues,
} from "@/zod/schema/studio";
import {
  type DeliveryBlock,
  type DeliveryDesign,
  type DeliveryStatus,
  type DeliveryTheme,
  deliveryStatusValues,
  deliveryThemeValues,
} from "@/zod/schema/studio-delivery";
import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  jsonSchema,
  nullableEnumField,
  nullableField,
} from "../helpers/mongo";

const amountField = () => nullableField(["int", "long", "double"]);

/** One workspace per owner. `kind` decides solo vs multi-member wording. */
export type StudioDoc = PrimaryKeyFields &
  TimestampFields & {
    /** References `app_user._id`. */
    ownerId: string;
    name: string;
    kind: StudioKind;
    phone: string | null;
    city: string | null;
    /** Defaults for new quotations; absent until first saved. */
    quoteSettings?: StudioQuoteSettings;
    /** Saved quotes to send in one tap (quick quote "Start from"). */
    quoteTemplates?: StudioQuoteTemplate[];
    /** Public enquiry page at /book/[slug]; absent until first opened. */
    landingPage?: StudioLandingPage;
    /**
     * Whether the studio takes new enquiries from its p4u profile and landing
     * page. Absent means open, so existing studios need no migration.
     */
    acceptingEnquiries?: boolean;
    /**
     * The studio's own services (Settings -> Services). Platform categories
     * and their prices live in `app_photographer_speciality`, which powers
     * the public search filters; each custom service sits under one of them.
     */
    customServices?: CustomService[];
    /** Reusable deliverable packages, applied from a project's Deliverables tab. */
    packages?: StudioPackage[];
    /** Default payment plan and enabled modes (Settings -> Payment & invoice). */
    paymentSettings?: { splits: SplitTemplate[]; modes: PaymentMode[] };
    invoiceSettings?: InvoiceSettings;
    /**
     * Per-studio document numbers, incremented atomically so a deleted
     * Q-0007 is never reissued.
     */
    counters?: { quotation?: number; invoice?: number };
    /**
     * The studio's own contract clauses ({studio}/{client} placeholders);
     * null/absent = the standard contract.
     */
    contractTemplate?: { title: string; body: string }[] | null;
    /** Secret for the private iCal feed of shoots; null = never shared. */
    calendarToken?: string | null;
    /** Channels for client-activity alerts; in-app is always on. */
    notifyOn?: { email: boolean };
    /**
     * Public availability: busy days = project event days + `blocks`.
     * Absent = not shown publicly and nothing blocked.
     */
    availability?: {
      public: boolean;
      /** `YYYY-MM-DD` days off; past days are pruned on write. */
      blocks: { date: string; note: string | null }[];
    };
    /** Last period each scheduled job ran for this studio (idempotency). */
    jobs?: { followUpDigest?: string };
  };

export type StudioLandingPage = {
  enabled: boolean;
  slug: string;
  headline: string;
  subtext: string | null;
  buttonLabel: string;
  thankYou: string | null;
  coverUrl: string | null;
  fields: LandingField[];
  /**
   * Contact links shown at the bottom of /book/[slug]. Absent on pages saved
   * before these existed (then phone/WhatsApp fall back to the studio phone);
   * null means the photographer chose to hide it.
   */
  instagram?: string | null;
  whatsapp?: string | null;
  phone?: string | null;
};

export type StudioRateCardItem = {
  id: string;
  name: string;
  unitPrice: number;
};

export type StudioQuoteTemplate = {
  id: string;
  name: string;
  items: { description: string; quantity: number; unitPrice: number }[];
  discount: number;
};

export type StudioQuoteSettings = {
  validDays: number;
  taxPercent: number;
  paymentPolicy: string | null;
  terms: string | null;
  rateCard: StudioRateCardItem[];
};

export type StudioMemberDoc = PrimaryKeyFields &
  TimestampFields & {
    /** References `app_studio._id` (cascade delete). */
    studioId: string;
    name: string;
    role: MemberRole;
    type: MemberType;
    phone: string | null;
    email: string | null;
    dayRate: number | null;
    /** The owner's own roster entry, created with the studio. */
    isOwner: boolean;
    // Set when invited from Photographers4U (Team -> Add from P4U).
    /** References `app_photographer._id`. */
    p4uPhotographerId?: string | null;
    /** References `app_user._id`; the invitee who must accept. */
    p4uUserId?: string | null;
    /** Absent for people added by hand (always usable). */
    inviteStatus?: MemberInviteStatus;
    invitedAt?: Date;
    respondedAt?: Date | null;
    /** Studio login (Settings -> Team access). Absent = "none". */
    accessLevel?: StudioAccessLevel;
    /** E.164 / lowercased email they log in with; set when access is given. */
    loginPhone?: string | null;
    loginEmail?: string | null;
    /** Last time they opened this studio. */
    lastSeenAt?: Date | null;
  };

/** One follow-up on an enquiry (call, WhatsApp, meeting...). */
export type StudioFollowUp = {
  id: string;
  /** UTC midnight of the day it's due. */
  dueAt: Date;
  time: string | null;
  mode: FollowUpMode;
  /** What to talk about. */
  note: string | null;
  status: FollowUpStatus;
  /** How it went, written when marked taken / not taken. */
  outcome: string | null;
  completedAt: Date | null;
  createdAt: Date;
};

export type StudioEnquiryDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    name: string;
    contact: string;
    email: string | null;
    receivedAt: Date;
    shootType: ShootType | null;
    eventDate: Date | null;
    venue: string | null;
    budget: number | null;
    guests: number | null;
    source: EnquirySource;
    status: EnquiryStatus;
    /** References `app_studio_member._id`. */
    assignedTo: string | null;
    notes: string | null;
    /** Set once the enquiry is converted into a project. */
    projectId: string | null;
    /** Absent on enquiries created before lead capture = "manual". */
    channel?: EnquiryChannel;
    /** Campaign tag from a tracked link (`?c=`), if any. */
    campaign?: string | null;
    /** Follow-up history, oldest first; absent on older enquiries. */
    followUps?: StudioFollowUp[];
    /** When the "still waiting for a reply" nudge went out. */
    nudgedAt?: Date | null;
  };

export type StudioEventCrew = {
  memberId: string;
  role: MemberRole;
};

/** Events (haldi, wedding, reception...) are embedded in their project. */
export type StudioProjectEvent = {
  id: string;
  name: string;
  /** UTC midnight of the event day. */
  date: Date;
  startTime: string | null;
  endTime: string | null;
  venue: string | null;
  /** Total crew wanted; the sum of `crewSizes` when those are set. */
  crewNeeded: number;
  crew: StudioEventCrew[];
  // Added with the Schedule tab; absent on older events.
  guestCount?: number | null;
  /** On-ground contact for the day. */
  contactNumber?: string | null;
  mapsUrl?: string | null;
  crewSizes?: Partial<Record<CrewSlot, number>>;
  services?: EventService[];
  notes?: string | null;
};

export type StudioContractSignature = {
  /** Full name the client typed when signing. */
  name: string;
  signedAt: Date;
  /** The additional terms as they were when signed. */
  terms: string | null;
  /**
   * The standard clauses exactly as shown when signed. They're generated
   * from code, so without this a later wording change would rewrite what
   * the client appears to have agreed to. Absent on older signatures.
   */
  sections?: { title: string; body: string }[];
  /** SHA-256 of sections + terms, for proving the record wasn't altered. */
  documentHash?: string;
  ip?: string | null;
  userAgent?: string | null;
};

export type StudioProjectDocument = {
  url: string;
  /** Original file name for uploads; null for pasted links. */
  fileName: string | null;
  /** Storage file id for uploads (to delete on replace); null for links. */
  fileId: string | null;
  kind: "pdf" | "image" | "link";
  updatedAt: Date;
};

export type StudioProjectDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    name: string;
    type: ShootType;
    clientName: string;
    clientPhone: string | null;
    clientEmail: string | null;
    status: ProjectStatus;
    contractStatus: ContractStatus;
    totalValue: number | null;
    notes: string | null;
    enquiryId: string | null;
    events: StudioProjectEvent[];
    /** Secret for the client portal link; created on first share. */
    portalToken?: string | null;
    /** Client WhatsApp group invite (chat.whatsapp.com); set on Overview. */
    whatsappGroupUrl?: string | null;
    /** Quote sent to the client (Quote tab): an upload or a pasted link. */
    quoteDocument?: StudioProjectDocument | null;
    /** Show the quote on the client portal. Defaults to true when unset. */
    quoteVisible?: boolean;
    /** What was promised to the client, in display order (Deliverables tab). */
    deliverables?: ProjectDeliverable[];
    /** Tax on top of `totalValue`, in percent (Payments tab). */
    taxPercent?: number;
    /** Planned instalments; statuses are derived from payments received. */
    paymentSplits?: PaymentSplit[];
    /** Show amounts and the payment plan on the client portal. Default true. */
    paymentsVisible?: boolean;
    /** Client-facing team list (Team tab); separate from event crew. */
    clientTeam?: ProjectTeamEntry[];
    // Contract tab -------------------------------------------------------
    /** Show the contract on the client portal. Default true. */
    contractVisible?: boolean;
    /** Client must sign before team, deliverables and WhatsApp unlock. */
    contractRequireSignature?: boolean;
    /** Extra terms added under the standard contract. */
    contractTerms?: string | null;
    contractSignature?: StudioContractSignature | null;
    /** When the contract was last emailed/shared, and first opened. */
    contractSentAt?: Date | null;
    contractViewedAt?: Date | null;
    /** 4-digit PIN for the client portal; null/absent = no PIN. */
    portalPin?: string | null;
    portalPinFailures?: number;
    portalPinLockedUntil?: Date | null;
  };

const timestamps = {
  createdAt: field("date"),
  updatedAt: field("date"),
};

export const studio = defineCollection({
  name: collectionName("studio"),
  validator: jsonSchema(["ownerId", "name", "kind", "createdAt"], {
    ownerId: field("string"),
    name: field("string"),
    kind: enumField(studioKindValues),
    phone: nullableField("string"),
    city: nullableField("string"),
    ...timestamps,
  }),
  indexes: [
    { key: { ownerId: 1 }, name: "studio_owner_unique", unique: true },
    {
      key: { "landingPage.slug": 1 },
      name: "studio_landing_slug_unique",
      unique: true,
      partialFilterExpression: { "landingPage.slug": { $type: "string" } },
    },
    {
      key: { calendarToken: 1 },
      name: "studio_calendar_token_unique",
      unique: true,
      partialFilterExpression: { calendarToken: { $type: "string" } },
    },
  ],
});

export const studioMember = defineCollection({
  name: collectionName("studio_member"),
  validator: jsonSchema(["studioId", "name", "role", "type", "createdAt"], {
    studioId: field("string"),
    name: field("string"),
    role: enumField(memberRoleValues),
    type: enumField(memberTypeValues),
    phone: nullableField("string"),
    email: nullableField("string"),
    dayRate: amountField(),
    isOwner: field("bool"),
    ...timestamps,
  }),
  indexes: [
    { key: { studioId: 1, name: 1 }, name: "studio_member_idx" },
    {
      // One invite/link per photographer per studio.
      key: { studioId: 1, p4uUserId: 1 },
      name: "studio_member_p4u_user_unique",
      unique: true,
      partialFilterExpression: { p4uUserId: { $type: "string" } },
    },
    {
      key: { p4uUserId: 1, inviteStatus: 1 },
      name: "studio_member_invitee_idx",
      partialFilterExpression: { p4uUserId: { $type: "string" } },
    },
  ],
});

export const studioEnquiry = defineCollection({
  name: collectionName("studio_enquiry"),
  validator: jsonSchema(
    ["studioId", "name", "contact", "receivedAt", "source", "status"],
    {
      studioId: field("string"),
      name: field("string"),
      contact: field("string"),
      email: nullableField("string"),
      receivedAt: field("date"),
      shootType: nullableEnumField(shootTypeValues),
      eventDate: nullableField("date"),
      venue: nullableField("string"),
      budget: amountField(),
      guests: amountField(),
      source: enumField(enquirySourceValues),
      status: enumField(enquiryStatusValues),
      assignedTo: nullableField("string"),
      notes: nullableField("string"),
      projectId: nullableField("string"),
      channel: enumField(enquiryChannelValues),
      campaign: nullableField("string"),
      followUps: { bsonType: "array" },
      ...timestamps,
    },
  ),
  indexes: [
    {
      key: { studioId: 1, receivedAt: -1 },
      name: "studio_enquiry_received_idx",
    },
    {
      key: { studioId: 1, "followUps.dueAt": 1 },
      name: "studio_enquiry_follow_up_idx",
    },
  ],
});

export const studioProject = defineCollection({
  name: collectionName("studio_project"),
  validator: jsonSchema(
    ["studioId", "name", "type", "clientName", "status", "events"],
    {
      studioId: field("string"),
      name: field("string"),
      type: enumField(shootTypeValues),
      clientName: field("string"),
      clientPhone: nullableField("string"),
      clientEmail: nullableField("string"),
      status: enumField(projectStatusValues),
      contractStatus: enumField(contractStatusValues),
      totalValue: amountField(),
      notes: nullableField("string"),
      enquiryId: nullableField("string"),
      events: { bsonType: "array" },
      ...timestamps,
    },
  ),
  indexes: [
    {
      key: { studioId: 1, createdAt: -1 },
      name: "studio_project_created_idx",
    },
    {
      key: { studioId: 1, "events.date": 1 },
      name: "studio_project_event_idx",
    },
  ],
});

// ---------------------------------------------------------------------------
// Finances, quotations, post production, client requests, data backup
// ---------------------------------------------------------------------------

export type StudioTransactionDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    kind: TransactionKind;
    projectId: string | null;
    /** Crew member paid (payouts). */
    memberId: string | null;
    category: ExpenseCategory | null;
    mode: PaymentMode;
    amount: number;
    /** UTC midnight of the transaction day. */
    date: Date;
    description: string | null;
  };

export type StudioQuotationItem = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
};

export type StudioQuotationDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    /** Per-studio running number, shown as Q-0001. */
    number: number;
    /** Secret for the client-facing quotation link. */
    token: string;
    title: string;
    clientName: string;
    clientPhone: string | null;
    clientEmail: string | null;
    shootType: ShootType;
    eventDate: Date | null;
    venue: string | null;
    enquiryId: string | null;
    projectId: string | null;
    items: StudioQuotationItem[];
    discount: number;
    taxPercent: number;
    validUntil: Date;
    paymentPolicy: string | null;
    terms: string | null;
    status: QuotationStatus;
    clientMessage: string | null;
    respondedAt: Date | null;
    /** 1 for the first quote on an enquiry, 2+ for revised ones. */
    revision?: number;
  };

export type StudioTaskDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    projectId: string | null;
    title: string;
    type: TaskType;
    assignedTo: string | null;
    status: TaskStatus;
    priority: TaskPriority;
    dueDate: Date | null;
    notes: string | null;
    completedAt: Date | null;
    /** Shown on the client portal; unset = by type (see isTaskClientVisible). */
    clientVisible?: boolean;
  };

export type StudioClientRequestDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    projectId: string;
    category: RequestCategory;
    message: string;
    /** "client" when sent from the portal, "studio" when logged by hand. */
    origin: "client" | "studio";
    status: RequestStatus;
    assignedTo: string | null;
    remark: string | null;
    resolvedAt: Date | null;
  };

export type StudioDataRecordDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    projectId: string;
    eventId: string;
    memberId: string;
    status: DataStatus;
    primaryLocation: string | null;
    backupLocation: string | null;
    notes: string | null;
  };

export const studioTransaction = defineCollection({
  name: collectionName("studio_transaction"),
  validator: jsonSchema(["studioId", "kind", "mode", "amount", "date"], {
    studioId: field("string"),
    kind: enumField(transactionKindValues),
    projectId: nullableField("string"),
    memberId: nullableField("string"),
    category: nullableEnumField(expenseCategoryValues),
    mode: enumField(paymentModeValues),
    amount: field(["int", "long", "double"]),
    date: field("date"),
    description: nullableField("string"),
    ...timestamps,
  }),
  indexes: [
    { key: { studioId: 1, date: -1 }, name: "studio_transaction_date_idx" },
    {
      key: { studioId: 1, projectId: 1 },
      name: "studio_transaction_project_idx",
    },
  ],
});

export const studioQuotation = defineCollection({
  name: collectionName("studio_quotation"),
  validator: jsonSchema(
    ["studioId", "number", "token", "title", "clientName", "items", "status"],
    {
      studioId: field("string"),
      number: field(["int", "long"]),
      token: field("string"),
      title: field("string"),
      clientName: field("string"),
      shootType: enumField(shootTypeValues),
      items: { bsonType: "array" },
      status: enumField(quotationStatusValues),
      validUntil: field("date"),
      ...timestamps,
    },
  ),
  indexes: [
    { key: { token: 1 }, name: "studio_quotation_token_unique", unique: true },
    {
      key: { studioId: 1, number: -1 },
      name: "studio_quotation_number_unique",
      unique: true,
    },
  ],
});

export const studioTask = defineCollection({
  name: collectionName("studio_task"),
  validator: jsonSchema(["studioId", "title", "type", "status", "priority"], {
    studioId: field("string"),
    projectId: nullableField("string"),
    title: field("string"),
    type: enumField(taskTypeValues),
    assignedTo: nullableField("string"),
    status: enumField(taskStatusValues),
    priority: enumField(taskPriorityValues),
    dueDate: nullableField("date"),
    notes: nullableField("string"),
    ...timestamps,
  }),
  indexes: [
    { key: { studioId: 1, createdAt: -1 }, name: "studio_task_created_idx" },
    { key: { studioId: 1, projectId: 1 }, name: "studio_task_project_idx" },
  ],
});

export const studioClientRequest = defineCollection({
  name: collectionName("studio_client_request"),
  validator: jsonSchema(
    ["studioId", "projectId", "category", "message", "status"],
    {
      studioId: field("string"),
      projectId: field("string"),
      category: enumField(requestCategoryValues),
      message: field("string"),
      origin: enumField(["client", "studio"]),
      status: enumField(requestStatusValues),
      assignedTo: nullableField("string"),
      remark: nullableField("string"),
      resolvedAt: nullableField("date"),
      ...timestamps,
    },
  ),
  indexes: [
    {
      key: { studioId: 1, status: 1, createdAt: 1 },
      name: "studio_client_request_status_idx",
    },
  ],
});

export const studioDataRecord = defineCollection({
  name: collectionName("studio_data_record"),
  validator: jsonSchema(
    ["studioId", "projectId", "eventId", "memberId", "status"],
    {
      studioId: field("string"),
      projectId: field("string"),
      eventId: field("string"),
      memberId: field("string"),
      status: enumField(dataStatusValues),
      primaryLocation: nullableField("string"),
      backupLocation: nullableField("string"),
      notes: nullableField("string"),
      ...timestamps,
    },
  ),
  indexes: [
    {
      key: { studioId: 1, projectId: 1, eventId: 1, memberId: 1 },
      name: "studio_data_record_unique",
      unique: true,
    },
  ],
});

/** Daily landing-page visit counter per tracking tag (`_id` is the bucket). */
export type StudioLandingVisitDoc = {
  _id: string;
  studioId: string;
  /** UTC midnight of the visit day (studio time). */
  date: Date;
  source: EnquirySource;
  campaign: string | null;
  count: number;
};

export const studioLandingVisit = defineCollection({
  name: collectionName("studio_landing_visit"),
  validator: jsonSchema(["studioId", "date", "source", "count"], {
    studioId: field("string"),
    date: field("date"),
    source: enumField(enquirySourceValues),
    campaign: nullableField("string"),
    count: field(["int", "long"]),
  }),
  indexes: [
    { key: { studioId: 1, date: -1 }, name: "studio_landing_visit_date_idx" },
  ],
});

// ---------------------------------------------------------------------------
// Deliverables pages (one per project, public at /d/[slug])
// ---------------------------------------------------------------------------

export type StudioDeliveryPassword = {
  /** better-auth scrypt hash; the plain password is never stored. */
  hash: string;
  hint: string | null;
};

export type StudioDeliveryDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    projectId: string;
    slug: string;
    name: string;
    status: DeliveryStatus;
    theme: DeliveryTheme;
    design: DeliveryDesign;
    blocks: DeliveryBlock[];
    password: StudioDeliveryPassword | null;
    /** Wrong-password lockout (see server/lib/attempt-lock). */
    passwordFailures?: number;
    passwordLockedUntil?: Date | null;
  };

export const studioDelivery = defineCollection({
  name: collectionName("studio_delivery"),
  validator: jsonSchema(
    ["studioId", "projectId", "slug", "name", "status", "theme", "blocks"],
    {
      studioId: field("string"),
      projectId: field("string"),
      slug: field("string"),
      name: field("string"),
      status: enumField(deliveryStatusValues),
      theme: enumField(deliveryThemeValues),
      design: { bsonType: "object" },
      blocks: { bsonType: "array" },
      password: { bsonType: ["object", "null"] },
      ...timestamps,
    },
  ),
  indexes: [
    {
      key: { studioId: 1, projectId: 1 },
      name: "studio_delivery_project_unique",
      unique: true,
    },
    { key: { slug: 1 }, name: "studio_delivery_slug_unique", unique: true },
    { key: { studioId: 1, updatedAt: -1 }, name: "studio_delivery_list_idx" },
  ],
});
