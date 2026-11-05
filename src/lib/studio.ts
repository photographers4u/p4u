import type {
  ContractStatus,
  DataStatus,
  EnquiryChannel,
  EnquirySource,
  EnquiryStatus,
  ExpenseCategory,
  LandingField,
  MemberRole,
  MemberType,
  PaymentMode,
  ProjectStatus,
  QuotationStatus,
  RequestCategory,
  ShootType,
  TaskPriority,
  TaskStatus,
  TaskType,
  TransactionKind,
} from "@/zod/schema/studio";

export const STUDIO_NAME = "P4U Studio";

/** Studio days are reckoned in India time, whatever the server's zone. */
export const STUDIO_TIME_ZONE = "Asia/Kolkata";

export const enquiryStatusLabels: Record<EnquiryStatus, string> = {
  new: "New",
  proposal_sent: "Proposal sent",
  following_up: "Following up",
  booked: "Booked",
  lost: "Lost",
};

/** Pill + dot classes per pipeline stage, in pipeline order. */
export const enquiryStatusStyles: Record<
  EnquiryStatus,
  { pill: string; dot: string; bar: string }
> = {
  new: {
    pill: "bg-blue-50 text-blue-700 ring-blue-600/15",
    dot: "bg-blue-500",
    bar: "bg-blue-500",
  },
  proposal_sent: {
    pill: "bg-amber-50 text-amber-700 ring-amber-600/15",
    dot: "bg-amber-500",
    bar: "bg-amber-400",
  },
  following_up: {
    pill: "bg-violet-50 text-violet-700 ring-violet-600/15",
    dot: "bg-violet-500",
    bar: "bg-violet-500",
  },
  booked: {
    pill: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
  },
  lost: {
    pill: "bg-slate-100 text-slate-600 ring-slate-500/15",
    dot: "bg-slate-400",
    bar: "bg-slate-300",
  },
};

export const enquirySourceLabels: Record<EnquirySource, string> = {
  p4u: "Photographers4U",
  instagram: "Instagram",
  facebook: "Facebook",
  whatsapp: "WhatsApp",
  google: "Google",
  referral: "Referral",
  website: "Website",
  walk_in: "Walk-in",
  other: "Other",
};

export const shootTypeLabels: Record<ShootType, string> = {
  wedding: "Wedding",
  pre_wedding: "Pre-wedding",
  engagement: "Engagement",
  birthday: "Birthday",
  maternity: "Maternity",
  baby: "Baby shoot",
  corporate: "Corporate",
  portrait: "Portrait",
  product: "Product",
  fashion: "Fashion",
  other: "Other",
};

export const projectStatusLabels: Record<ProjectStatus, string> = {
  active: "Active",
  completed: "Completed",
  archived: "Archived",
};

export const projectStatusStyles: Record<ProjectStatus, string> = {
  active: "bg-blue-50 text-blue-700 ring-blue-600/15",
  completed: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  archived: "bg-slate-100 text-slate-600 ring-slate-500/15",
};

export const contractStatusLabels: Record<ContractStatus, string> = {
  pending: "Pending",
  sent: "Sent",
  accepted: "Accepted",
};

export const contractStatusStyles: Record<ContractStatus, string> = {
  pending: "text-amber-600",
  sent: "text-blue-600",
  accepted: "text-emerald-600",
};

export const memberRoleLabels: Record<MemberRole, string> = {
  photographer: "Photographer",
  cinematographer: "Cinematographer",
  editor: "Editor",
  assistant: "Assistant",
  drone_operator: "Drone operator",
  album_designer: "Album designer",
  other: "Other",
};

export const memberTypeLabels: Record<MemberType, string> = {
  in_house: "In-house",
  freelancer: "Freelancer",
};

const inrCompactFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

/** `₹1,08,000` (or `₹1.1L` when `compact`). */
export function formatInr(value: number | null | undefined, compact = false) {
  if (value === null || value === undefined) return "—";

  return compact
    ? inrCompactFormatter.format(value)
    : inrFormatter.format(value);
}

/** `YYYY-MM-DD` -> UTC midnight. */
export function dateKeyToDate(key: string) {
  return new Date(`${key}T00:00:00.000Z`);
}

/** UTC-midnight date -> `YYYY-MM-DD`. */
export function dateToKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

const dateKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: STUDIO_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today's calendar day in studio time, as `YYYY-MM-DD`. */
export function todayKey(now = new Date()) {
  return dateKeyFormatter.format(now);
}

export function addDays(key: string, days: number) {
  const date = dateKeyToDate(key);
  date.setUTCDate(date.getUTCDate() + days);
  return dateToKey(date);
}

/** Monday of the week containing `key`. */
export function startOfWeek(key: string) {
  const weekday = dateKeyToDate(key).getUTCDay();
  return addDays(key, -((weekday + 6) % 7));
}

const formatters = {
  short: new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }),
  medium: new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }),
  weekday: new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }),
  long: new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }),
  month: new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }),
};

/** Formats a calendar day (a `YYYY-MM-DD` key or a UTC-midnight date). */
export function formatDay(
  value: string | Date | null | undefined,
  style: keyof typeof formatters = "medium",
) {
  if (!value) return "—";
  const date = typeof value === "string" ? dateKeyToDate(value) : value;
  return formatters[style].format(date);
}

export function formatTimeRange(start: string | null, end: string | null) {
  if (start && end) return `${start}–${end}`;
  return start ?? end ?? "";
}

export function getInitials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/** `{ value: label }` map -> select options. */
export function toOptions<T extends string>(labels: Record<T, string>) {
  return (Object.entries(labels) as [T, string][]).map(([value, label]) => ({
    value,
    label,
  }));
}

// ---------------------------------------------------------------------------
// Finances
// ---------------------------------------------------------------------------

export const transactionKindLabels: Record<TransactionKind, string> = {
  payment: "Client payment",
  expense: "Expense",
  payout: "Crew payout",
};

export const paymentModeLabels: Record<PaymentMode, string> = {
  upi: "UPI",
  bank_transfer: "Bank transfer",
  cash: "Cash",
  card: "Card",
  cheque: "Cheque",
  other: "Other",
};

export const expenseCategoryLabels: Record<ExpenseCategory, string> = {
  equipment: "Equipment",
  travel: "Travel",
  food: "Food",
  accommodation: "Accommodation",
  rent: "Rent",
  software: "Software",
  marketing: "Marketing",
  salaries: "Salaries",
  printing: "Printing & albums",
  other: "Other",
};

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

export const quotationStatusLabels: Record<QuotationStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  changes_requested: "Changes asked",
  declined: "Declined",
};

export const quotationStatusStyles: Record<QuotationStatus, string> = {
  draft: "bg-slate-100 text-slate-600 ring-slate-500/15",
  sent: "bg-blue-50 text-blue-700 ring-blue-600/15",
  accepted: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  changes_requested: "bg-amber-50 text-amber-700 ring-amber-600/15",
  declined: "bg-red-50 text-red-700 ring-red-600/15",
};

export const DEFAULT_QUOTE_SETTINGS = {
  validDays: 15,
  taxPercent: 0,
  paymentPolicy:
    "50% advance to block the dates. Balance on the day of the event.",
  terms: null as string | null,
  rateCard: [] as { id: string; name: string; unitPrice: number }[],
};

export function formatQuoteNumber(number: number) {
  return `Q-${String(number).padStart(4, "0")}`;
}

/** Subtotal, discount, tax on the discounted amount, and total (rupees). */
export function quotationTotals(quote: {
  items: { quantity: number; unitPrice: number }[];
  discount: number;
  taxPercent: number;
}) {
  const subtotal = quote.items.reduce(
    (sum, item) => sum + item.quantity * item.unitPrice,
    0,
  );
  const discount = Math.min(quote.discount, subtotal);
  const taxable = subtotal - discount;
  const tax = Math.round((taxable * quote.taxPercent) / 100);
  return { subtotal, discount, tax, total: taxable + tax };
}

// ---------------------------------------------------------------------------
// Post production
// ---------------------------------------------------------------------------

export const taskTypeLabels: Record<TaskType, string> = {
  photos: "Photos",
  video: "Film",
  album: "Album",
  reel: "Reel",
  teaser: "Teaser",
  other: "Other",
};

export const taskStatusLabels: Record<TaskStatus, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  review: "For review",
  done: "Done",
};

export const taskStatusStyles: Record<
  TaskStatus,
  { pill: string; dot: string }
> = {
  not_started: {
    pill: "bg-slate-100 text-slate-600 ring-slate-500/15",
    dot: "bg-slate-400",
  },
  in_progress: {
    pill: "bg-amber-50 text-amber-700 ring-amber-600/15",
    dot: "bg-amber-500",
  },
  review: {
    pill: "bg-blue-50 text-blue-700 ring-blue-600/15",
    dot: "bg-blue-500",
  },
  done: {
    pill: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
    dot: "bg-emerald-500",
  },
};

export const taskPriorityLabels: Record<TaskPriority, string> = {
  none: "No priority",
  low: "Low",
  medium: "Medium",
  high: "High",
};

export const taskPriorityStyles: Record<TaskPriority, string> = {
  none: "text-muted-foreground",
  low: "text-slate-600",
  medium: "text-amber-600",
  high: "text-red-600",
};

// ---------------------------------------------------------------------------
// Client requests & data
// ---------------------------------------------------------------------------

export const requestCategoryLabels: Record<RequestCategory, string> = {
  photos: "Photos",
  video: "Film",
  album: "Album",
  other: "Other",
};

export const dataStatusLabels: Record<DataStatus, string> = {
  pending: "Not recorded",
  copied: "Copied",
  backed_up: "Backed up",
};

export const dataStatusStyles: Record<DataStatus, string> = {
  pending: "bg-slate-100 text-slate-600 ring-slate-500/15",
  copied: "bg-amber-50 text-amber-700 ring-amber-600/15",
  backed_up: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
};

/** wa.me link; bare 10-digit numbers are treated as Indian. */
export function whatsappLink(phone: string, text?: string) {
  const digits = phone.replace(/\D/g, "");
  const number = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${number}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
}

export function daysSince(date: Date, now = new Date()) {
  return Math.floor((now.getTime() - date.getTime()) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Lead capture
// ---------------------------------------------------------------------------

export const enquiryChannelLabels: Record<EnquiryChannel, string> = {
  manual: "Added by you",
  p4u_profile: "P4U profile",
  landing_page: "Landing page",
  p4u_call: "Called via P4U",
};

export const landingFieldLabels: Record<LandingField, string> = {
  email: "Email",
  shootType: "Shoot type",
  eventDate: "Event date",
  venue: "Location / venue",
  guests: "Number of guests",
  budget: "Budget",
  message: "Tell us more",
};

export const DEFAULT_LANDING_PAGE = {
  enabled: true,
  headline: "Let's capture your story",
  subtext: "Share a few details and we'll get back to you within 24 hours.",
  buttonLabel: "Send enquiry",
  thankYou: "Thank you! We've got your details and will reach out shortly.",
  coverUrl: null as string | null,
  fields: [
    "email",
    "shootType",
    "eventDate",
    "venue",
    "budget",
    "message",
  ] as LandingField[],
};

/** One-click tracked links on the Landing page tab. */
export const TRACKED_LINK_PRESETS: {
  src: string;
  label: string;
  hint: string;
}[] = [
  { src: "instagram", label: "Instagram bio", hint: "Link in bio" },
  { src: "whatsapp", label: "WhatsApp", hint: "Status, catalogue, chats" },
  { src: "facebook", label: "Facebook", hint: "Page and posts" },
  { src: "meta-ads", label: "Meta ads", hint: "Instagram & Facebook ads" },
  { src: "google", label: "Google", hint: "Business profile & ads" },
  { src: "website", label: "Website", hint: "Button on your site" },
];

const SOURCE_ALIASES: Record<string, EnquirySource> = {
  ig: "instagram",
  insta: "instagram",
  instagram: "instagram",
  fb: "facebook",
  facebook: "facebook",
  meta: "facebook",
  "meta-ads": "facebook",
  wa: "whatsapp",
  whatsapp: "whatsapp",
  google: "google",
  gmb: "google",
  "google-ads": "google",
  website: "website",
  web: "website",
  site: "website",
  referral: "referral",
  p4u: "p4u",
  photographers4u: "p4u",
  "photographers4u.com": "p4u",
};

/**
 * Maps a link's `src` tag to a source. Ad and unknown tags keep their raw
 * value as the campaign so nothing about the link is lost. An untagged visit
 * is someone who reached the enquiry page on photographers4u.com directly,
 * so it counts as Photographers4U rather than "other".
 */
export function resolveTrackingSource(
  src: string | null,
  campaign: string | null,
): { source: EnquirySource; campaign: string | null } {
  if (!src) return { source: "p4u", campaign };
  const source = SOURCE_ALIASES[src] ?? "other";
  const keepTag = !SOURCE_ALIASES[src] || src.endsWith("-ads");
  return {
    source,
    campaign: campaign ?? (keepTag ? src : null),
  };
}

export function slugifyLanding(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}
