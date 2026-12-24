import "server-only";

import { env } from "@/lib/env";
import {
  isPhonePlaceholderEmail,
  PHONE_SIGNUP_PLACEHOLDER_NAME,
} from "@/lib/phone";
import { postHogLog } from "@/lib/posthog-logs";
import { captureServerEvent } from "@/lib/posthog-server";
import {
  addDays,
  DEFAULT_LANDING_PAGE,
  dateKeyToDate,
  dateToKey,
  formatDay,
  resolveTrackingSource,
  shootTypeLabels,
  slugifyLanding,
  todayKey,
} from "@/lib/studio";
import { collections } from "@/server/db";
import { type StudioRecord, studioEnquiryDal } from "@/server/db/dal/studio";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { isDuplicateKeyError } from "@/server/db/helpers/mongo";
import type { StudioLandingPage } from "@/server/db/schema";
import {
  ensureStudioForPhotographer,
  requireStudio,
} from "@/server/services/studio";
import {
  notifyClient,
  notifyStudioOwner,
} from "@/server/services/studio-notify";
import type {
  EnquiryChannel,
  EnquirySource,
  LandingPageInput,
  PublicEnquiryInput,
} from "@/zod/schema/studio";

// ---------------------------------------------------------------------------
// Landing page settings
// ---------------------------------------------------------------------------

/** Returns the studio's landing page, creating it (with a free slug) once. */
export async function ensureLandingPage(
  studio: StudioRecord,
): Promise<StudioLandingPage> {
  if (studio.landingPage) return studio.landingPage;

  const base = slugifyLanding(studio.name) || "studio";

  for (let attempt = 0; attempt < 5; attempt++) {
    const slug =
      attempt === 0
        ? base.padEnd(3, "0")
        : `${base.slice(0, 32)}-${Math.random().toString(36).slice(2, 6)}`;
    const page: StudioLandingPage = { ...DEFAULT_LANDING_PAGE, slug };

    try {
      const { modifiedCount } = await collections.studio.updateOne(
        { _id: studio.id, landingPage: { $exists: false } },
        { $set: { landingPage: page } },
      );
      // The booking page is created the first time Studio's Enquiries
      // screen opens, so this marks the photographer's first real Studio use.
      if (modifiedCount > 0) {
        await captureServerEvent({
          userId: studio.ownerId,
          event: "studio_opened",
          studio: { id: studio.id, name: studio.name, city: studio.city },
          actingUser: true,
        });
      }
      const saved = await collections.studio.findOne(
        { _id: studio.id },
        { projection: { landingPage: 1 } },
      );
      if (saved?.landingPage) return saved.landingPage;
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
    }
  }

  throw new ConflictError("Couldn't reserve a landing page link. Try again.");
}

export async function updateLandingPage(
  userId: string,
  input: LandingPageInput,
) {
  const studio = await requireStudio(userId, "settings.manage");
  const page: StudioLandingPage = {
    ...input,
    fields: [...new Set(input.fields)],
  };

  try {
    await collections.studio.updateOne(
      { _id: studio.id },
      { $set: { landingPage: page, updatedAt: new Date() } },
    );
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ConflictError("That link is already taken. Try another.");
    }
    throw error;
  }

  const wasLive = Boolean(studio.landingPage?.enabled);
  if (page.enabled !== wasLive) {
    await captureServerEvent({
      userId,
      event: page.enabled
        ? "booking_page_published"
        : "booking_page_unpublished",
      properties: { field_count: page.fields.length },
      studio: { id: studio.id, name: studio.name, city: studio.city },
      actingUser: true,
    });
  }
}

export async function getPublicLandingPage(slug: string) {
  const studio = await collections.studio.findOne({
    "landingPage.slug": slug,
    "landingPage.enabled": true,
  });

  if (!studio?.landingPage) return null;

  return {
    studio: {
      name: studio.name,
      city: studio.city,
      phone: studio.phone,
      acceptingEnquiries: isAcceptingEnquiries(studio),
    },
    page: studio.landingPage,
  };
}

// ---------------------------------------------------------------------------
// Enquiry availability
// ---------------------------------------------------------------------------

/** Studios are open for enquiries unless the owner has paused them. */
export function isAcceptingEnquiries(studio: { acceptingEnquiries?: boolean }) {
  return studio.acceptingEnquiries !== false;
}

export async function setAcceptingEnquiries(
  userId: string,
  acceptingEnquiries: boolean,
) {
  const studio = await requireStudio(userId, "settings.manage");
  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { acceptingEnquiries, updatedAt: new Date() } },
  );
}

function closedError(name: string) {
  return new BadRequestError(
    `${name} isn't taking new enquiries right now. Please check back later.`,
  );
}

export type ProfileEnquiryConfig = Pick<
  StudioLandingPage,
  "headline" | "subtext" | "buttonLabel" | "thankYou" | "coverUrl" | "fields"
> & { acceptingEnquiries: boolean };

/**
 * Popup settings for the "Enquire" button on a p4u profile. Mirrors the
 * studio's landing page (Studio → Enquiries → Landing page), falling back to
 * the defaults when the photographer hasn't set one up yet.
 */
export async function getProfileEnquiryConfig(
  photographerId: string,
): Promise<ProfileEnquiryConfig> {
  const fallback: ProfileEnquiryConfig = {
    ...DEFAULT_LANDING_PAGE,
    acceptingEnquiries: true,
  };

  const photographer = await collections.photographer.findOne(
    { _id: photographerId },
    { projection: { userId: 1 } },
  );
  if (!photographer) return fallback;

  const studio = await collections.studio.findOne(
    { ownerId: photographer.userId },
    { projection: { landingPage: 1, acceptingEnquiries: 1 } },
  );
  const acceptingEnquiries = studio ? isAcceptingEnquiries(studio) : true;
  const page = studio?.landingPage;
  if (!page) return { ...fallback, acceptingEnquiries };

  return {
    headline: page.headline,
    subtext: page.subtext,
    buttonLabel: page.buttonLabel,
    thankYou: page.thankYou,
    coverUrl: page.coverUrl,
    fields: page.fields,
    acceptingEnquiries,
  };
}

// ---------------------------------------------------------------------------
// Visits & enquiries from public forms
// ---------------------------------------------------------------------------

export async function recordLandingVisit(
  slug: string,
  src: string | null,
  campaignTag: string | null,
) {
  const studio = await collections.studio.findOne(
    { "landingPage.slug": slug, "landingPage.enabled": true },
    { projection: { _id: 1 } },
  );
  if (!studio) return;

  const { source, campaign } = resolveTrackingSource(src, campaignTag);
  const day = todayKey();

  await collections.studioLandingVisit.updateOne(
    { _id: `${studio._id}:${day}:${source}:${campaign ?? ""}` },
    {
      $inc: { count: 1 },
      $setOnInsert: {
        studioId: studio._id,
        date: dateKeyToDate(day),
        source,
        campaign,
      },
    },
    { upsert: true },
  );
}

const CHANNEL_NOTIFICATION_BODY: Record<EnquiryChannel, string> = {
  manual: "Added to your Studio",
  p4u_profile: "Sent from your Photographers4U profile",
  landing_page: "Sent from your P4U Studio landing page",
  p4u_call: "Tapped Call on your Photographers4U profile",
};

/** A form resubmitted by the same phone within this window isn't a new lead. */
const FORM_LEAD_DEDUPE_MS = 10 * 60 * 1000;

async function createLead(
  studio: { id: string; ownerId: string },
  input: PublicEnquiryInput,
  lead: {
    source: EnquirySource;
    channel: EnquiryChannel;
    campaign: string | null;
  },
) {
  if (lead.channel !== "p4u_call") {
    // Double-taps and refresh-resubmits would otherwise ping the studio twice.
    const duplicate = await collections.studioEnquiry.findOne(
      {
        studioId: studio.id,
        contact: input.phone,
        createdAt: { $gte: new Date(Date.now() - FORM_LEAD_DEDUPE_MS) },
      },
      { projection: { _id: 1 } },
    );
    if (duplicate) return null;
  }

  const enquiry = await studioEnquiryDal.create(studio.id, {
    name: input.name,
    contact: input.phone,
    email: input.email,
    receivedAt: dateKeyToDate(todayKey()),
    shootType: input.shootType,
    eventDate: input.eventDate ? dateKeyToDate(input.eventDate) : null,
    venue: input.venue,
    budget: input.budget,
    guests: input.guests,
    source: lead.source,
    status: "new",
    assignedTo: null,
    notes: input.message,
    projectId: null,
    channel: lead.channel,
    campaign: lead.campaign,
  });

  postHogLog("info", "studio enquiry created", {
    channel: lead.channel,
    source: lead.source,
    has_event_date: Boolean(input.eventDate),
  });
  // Sent by a client, so it's the photographer's funnel, not the visitor's.
  await captureServerEvent({
    userId: studio.ownerId,
    event: "studio_enquiry_received",
    properties: {
      channel: lead.channel,
      source: lead.source,
      campaign: lead.campaign,
      has_event_date: Boolean(input.eventDate),
      has_budget: Boolean(input.budget),
    },
    studio: { id: studio.id },
  });

  // Best-effort; a missed notification must never lose the lead itself.
  await sendLeadAlerts(studio.id, input, lead.channel);
  return enquiry;
}

/**
 * Tells the studio about a new lead (in-app and email) and, for form
 * enquiries, confirms to the client that it arrived.
 */
async function sendLeadAlerts(
  studioId: string,
  input: PublicEnquiryInput,
  channel: EnquiryChannel,
) {
  const studio = await collections.studio.findOne(
    { _id: studioId },
    { projection: { name: 1 } },
  );
  const studioName = studio?.name ?? "the studio";
  const shoot = input.shootType
    ? shootTypeLabels[input.shootType].toLowerCase()
    : "a shoot";
  const date = input.eventDate
    ? formatDay(input.eventDate, "long")
    : "a date to be decided";
  const enquiriesUrl = `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}/studio/enquiries`;

  await Promise.all([
    notifyStudioOwner(
      studioId,
      {
        type: "enquiry_received",
        title: `New enquiry from ${input.name}`,
        body: CHANNEL_NOTIFICATION_BODY[channel],
        link: "/studio/enquiries",
      },
      {
        email: {
          subject: `New enquiry from ${input.name}`,
          preview: `${input.name} wants to book you for ${shoot}`,
          heading: "You have a new enquiry",
          lines: [
            `${input.name} wants to book you for ${shoot} on ${date}.`,
            [
              `Phone: ${input.phone}`,
              input.email ? `Email: ${input.email}` : null,
              input.venue ? `Venue: ${input.venue}` : null,
              input.budget
                ? `Budget: ₹${input.budget.toLocaleString("en-IN")}`
                : null,
            ]
              .filter(Boolean)
              .join("\n"),
            input.message ? `“${input.message}”` : null,
            CHANNEL_NOTIFICATION_BODY[channel],
          ].filter((line): line is string => Boolean(line)),
          cta: { label: "Open enquiries", url: enquiriesUrl },
          footnote: "Leads that hear back within an hour book far more often.",
        },
      },
    ),
    channel === "p4u_call"
      ? null
      : notifyClient(input.email, {
          email: {
            subject: `Your enquiry reached ${studioName}`,
            preview: `${studioName} has your enquiry`,
            heading: "Your enquiry is on its way",
            lines: [
              `Hi ${input.name},`,
              `${studioName} has received your enquiry for ${shoot} on ${date}. They'll get back to you soon.`,
            ],
            footnote: "Sent by Photographers4U on behalf of the studio.",
          },
        }),
  ]);
}

export async function submitLandingEnquiry(
  slug: string,
  input: PublicEnquiryInput,
) {
  // Bots fill every field, including the hidden one; pretend it worked.
  if (input.hpField) return;

  const studio = await collections.studio.findOne(
    { "landingPage.slug": slug, "landingPage.enabled": true },
    { projection: { _id: 1, ownerId: 1, name: 1, acceptingEnquiries: 1 } },
  );
  if (!studio) throw new NotFoundError("This enquiry page isn't available.");
  if (!isAcceptingEnquiries(studio)) throw closedError(studio.name);

  await createLead({ id: studio._id, ownerId: studio.ownerId }, input, {
    ...resolveTrackingSource(input.src, input.campaign),
    channel: "landing_page",
  });
}

/**
 * Enquiry from a photographer's public p4u profile. Lands in their Studio,
 * creating the workspace on the fly if they haven't opened Studio yet.
 */
export async function submitProfileEnquiry(
  photographerId: string,
  input: PublicEnquiryInput,
  senderUserId: string | null,
) {
  if (input.hpField) return;

  // Only live profiles take enquiries; this also stops a Studio being
  // created for draft or rejected photographers.
  const photographer = await collections.photographer.findOne(
    { _id: photographerId, isPublished: true },
    { projection: { userId: 1, name: 1 } },
  );
  if (!photographer) throw new NotFoundError("Photographer not found.");
  if (senderUserId && senderUserId === photographer.userId) {
    throw new BadRequestError("You can't send an enquiry to yourself.");
  }

  const studio = await ensureStudioForPhotographer(photographer.userId);
  if (!studio) throw new NotFoundError("Photographer not found.");
  if (!isAcceptingEnquiries(studio)) {
    throw closedError(photographer.name ?? "This photographer");
  }

  await createLead(studio, input, {
    source: "p4u",
    channel: "p4u_profile",
    campaign: input.campaign,
  });
}

/** A caller who taps Call again within this window doesn't add a new lead. */
const CALL_LEAD_DEDUPE_MS = 24 * 60 * 60 * 1000;

/**
 * Logs a "Call" tap on a p4u profile as a lead in the photographer's Studio,
 * so they can see who rang them. Only signed-in users can reveal the number,
 * so the caller's account is always known. Phone sign-ups have a placeholder
 * email and name, so the lead uses their phone number instead. Repeat taps
 * from the same caller within a day are folded into the existing lead.
 */
export async function recordProfileCallLead(
  photographerId: string,
  callerUserId: string,
) {
  const [photographer, caller] = await Promise.all([
    collections.photographer.findOne(
      { _id: photographerId, isPublished: true },
      { projection: { userId: 1 } },
    ),
    collections.user.findOne(
      { _id: callerUserId },
      { projection: { name: 1, email: 1, phoneNumber: 1 } },
    ),
  ]);
  if (!photographer || !caller) return;
  if (photographer.userId === callerUserId) return;

  const email = isPhonePlaceholderEmail(caller.email) ? null : caller.email;
  const contact = caller.phoneNumber || email;
  if (!contact) return;
  const name = caller.name?.trim();
  const displayName =
    name && name !== PHONE_SIGNUP_PLACEHOLDER_NAME ? name : contact;

  const studio = await ensureStudioForPhotographer(photographer.userId);
  if (!studio || !isAcceptingEnquiries(studio)) return;

  const recent = await collections.studioEnquiry.findOne(
    {
      studioId: studio.id,
      channel: "p4u_call",
      contact,
      createdAt: { $gte: new Date(Date.now() - CALL_LEAD_DEDUPE_MS) },
    },
    { projection: { _id: 1 } },
  );
  if (recent) return;

  await createLead(
    studio,
    {
      name: displayName,
      phone: contact,
      email,
      shootType: null,
      eventDate: null,
      venue: null,
      guests: null,
      budget: null,
      message: "Tapped Call on your Photographers4U profile.",
      src: null,
      campaign: null,
    },
    { source: "p4u", channel: "p4u_call", campaign: null },
  );
}

// ---------------------------------------------------------------------------
// Analytics
// ---------------------------------------------------------------------------

export const analyticsRangeValues = ["30", "90", "365", "all"] as const;
export type AnalyticsRange = (typeof analyticsRangeValues)[number];

type Bucket = {
  visits: number;
  enquiries: number;
  booked: number;
  value: number;
};

const emptyBucket = (): Bucket => ({
  visits: 0,
  enquiries: 0,
  booked: 0,
  value: 0,
});

export async function getLeadAnalytics(
  studio: StudioRecord,
  range: AnalyticsRange,
) {
  const today = todayKey();
  const from =
    range === "all" ? null : dateKeyToDate(addDays(today, -Number(range) + 1));
  const dateFilter = from ? { $gte: from } : { $exists: true };

  const [enquiries, visits] = await Promise.all([
    collections.studioEnquiry
      .find({ studioId: studio.id, receivedAt: dateFilter })
      .toArray(),
    collections.studioLandingVisit
      .find({ studioId: studio.id, date: dateFilter })
      .toArray(),
  ]);

  const projectIds = enquiries
    .map((enquiry) => enquiry.projectId)
    .filter((id): id is string => !!id);
  const projects = projectIds.length
    ? await collections.studioProject
        .find(
          { studioId: studio.id, _id: { $in: projectIds } },
          { projection: { totalValue: 1 } },
        )
        .toArray()
    : [];
  const projectValue = new Map(projects.map((p) => [p._id, p.totalValue ?? 0]));

  const bySource = new Map<EnquirySource, Bucket>();
  const byCampaign = new Map<string, Bucket & { source: EnquirySource }>();
  const byChannel = new Map<EnquiryChannel, Bucket>();
  const daily = new Map<string, { visits: number; enquiries: number }>();
  const totals = emptyBucket();
  let landingEnquiries = 0;

  const bucket = <K>(map: Map<K, Bucket>, key: K) => {
    let entry = map.get(key);
    if (!entry) {
      entry = emptyBucket();
      map.set(key, entry);
    }
    return entry;
  };
  const day = (key: string) => {
    let entry = daily.get(key);
    if (!entry) {
      entry = { visits: 0, enquiries: 0 };
      daily.set(key, entry);
    }
    return entry;
  };

  for (const visit of visits) {
    totals.visits += visit.count;
    bucket(bySource, visit.source).visits += visit.count;
    if (visit.campaign) {
      const campaign =
        byCampaign.get(visit.campaign) ??
        byCampaign
          .set(visit.campaign, { ...emptyBucket(), source: visit.source })
          .get(visit.campaign);
      if (campaign) campaign.visits += visit.count;
    }
    day(dateToKey(visit.date)).visits += visit.count;
  }

  for (const enquiry of enquiries) {
    const channel = enquiry.channel ?? "manual";
    const isBooked = enquiry.status === "booked" || !!enquiry.projectId;
    const value = enquiry.projectId
      ? (projectValue.get(enquiry.projectId) ?? 0)
      : 0;
    const targets: Bucket[] = [
      totals,
      bucket(bySource, enquiry.source),
      bucket(byChannel, channel),
    ];

    if (enquiry.campaign) {
      const campaign =
        byCampaign.get(enquiry.campaign) ??
        byCampaign
          .set(enquiry.campaign, { ...emptyBucket(), source: enquiry.source })
          .get(enquiry.campaign);
      if (campaign) targets.push(campaign);
    }

    for (const target of targets) {
      target.enquiries += 1;
      if (isBooked) {
        target.booked += 1;
        target.value += value;
      }
    }
    if (channel === "landing_page") landingEnquiries += 1;
    day(dateToKey(enquiry.receivedAt)).enquiries += 1;
  }

  // Trend over the last 30 days (or the whole range if shorter).
  const trendDays = range === "all" ? 30 : Math.min(30, Number(range));
  const trend = Array.from({ length: trendDays }, (_, i) => {
    const key = addDays(today, i - trendDays + 1);
    return { day: key, ...(daily.get(key) ?? { visits: 0, enquiries: 0 }) };
  });

  const sortRows = <T extends Bucket>(rows: T[]) =>
    rows.sort((a, b) => b.enquiries - a.enquiries || b.visits - a.visits);

  return {
    totals: {
      ...totals,
      landingEnquiries,
      conversion: totals.visits
        ? Math.round((landingEnquiries / totals.visits) * 1000) / 10
        : null,
    },
    bySource: sortRows(
      [...bySource.entries()].map(([source, row]) => ({ source, ...row })),
    ),
    byCampaign: sortRows(
      [...byCampaign.entries()].map(([campaign, row]) => ({
        campaign,
        ...row,
      })),
    ),
    byChannel: [...byChannel.entries()].map(([channel, row]) => ({
      channel,
      ...row,
    })),
    trend,
  };
}
