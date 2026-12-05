import "server-only";

import { env } from "@/lib/env";
import {
  addDays,
  dateKeyToDate,
  dateToKey,
  followUpState,
  quotationTotals,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import { collections } from "@/server/db";
import {
  type StudioEnquiryRecord,
  type StudioRecord,
  studioEnquiryDal,
  studioProjectDal,
} from "@/server/db/dal/studio";
import { studioQuotationDal } from "@/server/db/dal/studio-ops";
import { newId } from "@/server/db/helpers/base-column";
import { BadRequestError, NotFoundError } from "@/server/db/helpers/errors";
import type { StudioFollowUp, StudioQuoteTemplate } from "@/server/db/schema";
import { projectForEnquiry, requireStudio } from "@/server/services/studio";
import {
  createQuotation,
  createTransaction,
  getQuoteSettings,
  projectForQuotation,
} from "@/server/services/studio-ops";
import type {
  EnquiryBookInput,
  FollowUpInput,
  FollowUpResultInput,
  QuickQuoteInput,
} from "@/zod/schema/studio";

/**
 * The lead pipeline a photographer actually works:
 * enquiry -> quick quote -> follow-ups -> booked (or lost).
 */

const CLOSED = new Set(["booked", "lost"]);

function toFollowUp(input: FollowUpInput): StudioFollowUp {
  return {
    id: newId(),
    dueAt: dateKeyToDate(input.date),
    time: input.time,
    mode: input.mode,
    note: input.note,
    status: "scheduled",
    outcome: null,
    completedAt: null,
    createdAt: new Date(),
  };
}

async function requireEnquiry(studioId: string, enquiryId: string) {
  const enquiry = await studioEnquiryDal.get(studioId, enquiryId);
  if (!enquiry) throw new NotFoundError("Enquiry not found.");
  return enquiry;
}

// ---------------------------------------------------------------------------
// Follow-ups
// ---------------------------------------------------------------------------

export async function scheduleFollowUp(
  userId: string,
  enquiryId: string,
  input: FollowUpInput,
) {
  const studio = await requireStudio(userId);
  const enquiry = await requireEnquiry(studio.id, enquiryId);

  if (CLOSED.has(enquiry.status)) {
    throw new BadRequestError(
      "This lead is closed. Reopen it before scheduling a follow-up.",
    );
  }

  const followUp = toFollowUp(input);
  await studioEnquiryDal.addFollowUp(studio.id, enquiryId, followUp);
  return followUp;
}

/**
 * Marks a follow-up as taken or not taken, and in the same step can book the
 * next one or close the lead.
 */
export async function recordFollowUpResult(
  userId: string,
  enquiryId: string,
  followUpId: string,
  input: FollowUpResultInput,
) {
  const studio = await requireStudio(userId);
  const enquiry = await studioEnquiryDal.updateFollowUp(
    studio.id,
    enquiryId,
    followUpId,
    {
      status: input.status,
      outcome: input.outcome,
      completedAt: new Date(),
    },
  );

  if (!enquiry) throw new NotFoundError("Follow-up not found.");

  // Closing the lead either way ends its follow-ups. ("booked" used to fall
  // through and leave the lead in "following up".)
  if (input.closeAs === "lost" || input.closeAs === "booked") {
    await studioEnquiryDal.clearScheduledFollowUps(studio.id, enquiryId);
    await studioEnquiryDal.update(studio.id, enquiryId, {
      status: input.closeAs,
    });
    return { enquiryId };
  }

  if (input.next && !CLOSED.has(enquiry.status)) {
    await studioEnquiryDal.addFollowUp(
      studio.id,
      enquiryId,
      toFollowUp(input.next),
    );
  }

  // Once the first follow-up happens, the lead is in the follow-up stage.
  if (enquiry.status === "new" || enquiry.status === "proposal_sent") {
    await studioEnquiryDal.update(studio.id, enquiryId, {
      status: "following_up",
    });
  }

  return { enquiryId };
}

export async function deleteFollowUp(
  userId: string,
  enquiryId: string,
  followUpId: string,
) {
  const studio = await requireStudio(userId);
  const enquiry = await studioEnquiryDal.removeFollowUp(
    studio.id,
    enquiryId,
    followUpId,
  );
  if (!enquiry) throw new NotFoundError("Follow-up not found.");
}

/** Closing a lead (booked/lost) drops the follow-ups still to do. */
export async function clearFollowUpsIfClosed(
  studioId: string,
  enquiry: Pick<StudioEnquiryRecord, "id" | "status">,
) {
  if (CLOSED.has(enquiry.status)) {
    await studioEnquiryDal.clearScheduledFollowUps(studioId, enquiry.id);
  }
}

export type FollowUpBoardItem = {
  followUp: StudioFollowUp;
  state: ReturnType<typeof followUpState>;
  dateKey: string;
  enquiry: Pick<
    StudioEnquiryRecord,
    "id" | "name" | "contact" | "status" | "shootType" | "eventDate"
  >;
  /** How many follow-ups this lead has had before this one. */
  attempt: number;
};

/**
 * Follow-ups due in `month` (`YYYY-MM`), plus every overdue one from earlier
 * months, with counts for the month summary.
 */
/**
 * Follow-ups due in [from, to) (day keys), plus every overdue one from
 * before `from`, each sorted by day and time.
 */
export async function getFollowUpsInRange(
  studio: StudioRecord,
  from: string,
  to: string,
) {
  const today = todayKey();
  const enquiries = await studioEnquiryDal.listForFollowUps(
    studio.id,
    dateKeyToDate(from),
    dateKeyToDate(to),
    dateKeyToDate(today),
  );

  const items: FollowUpBoardItem[] = [];
  const overdue: FollowUpBoardItem[] = [];

  for (const enquiry of enquiries) {
    const summary = {
      id: enquiry.id,
      name: enquiry.name,
      contact: enquiry.contact,
      status: enquiry.status,
      shootType: enquiry.shootType,
      eventDate: enquiry.eventDate,
    };
    const ordered = [...(enquiry.followUps ?? [])].sort(
      (a, b) => a.dueAt.getTime() - b.dueAt.getTime(),
    );

    ordered.forEach((followUp, index) => {
      const dateKey = dateToKey(followUp.dueAt);
      const state = followUpState(followUp, today);
      const item = {
        followUp,
        state,
        dateKey,
        enquiry: summary,
        attempt: index + 1,
      };

      if (state === "overdue" && dateKey < from) overdue.push(item);
      else if (dateKey >= from && dateKey < to) items.push(item);
    });
  }

  const byDay = (a: FollowUpBoardItem, b: FollowUpBoardItem) =>
    a.dateKey.localeCompare(b.dateKey) ||
    (a.followUp.time ?? "99").localeCompare(b.followUp.time ?? "99");
  items.sort(byDay);
  overdue.sort(byDay);

  return { today, items, overdue };
}

export function countFollowUpStates(items: FollowUpBoardItem[]) {
  const counts = {
    total: items.length,
    done: 0,
    missed: 0,
    pending: 0,
    overdue: 0,
  };
  for (const item of items) {
    if (item.state === "done") counts.done += 1;
    else if (item.state === "missed") counts.missed += 1;
    else if (item.state === "overdue") counts.overdue += 1;
    else counts.pending += 1;
  }
  return counts;
}

/** Follow-ups due today or already overdue (for tab badges / dashboard). */
export async function countDueFollowUps(studioId: string) {
  const today = todayKey();
  const tomorrow = dateKeyToDate(addDays(today, 1));
  const enquiries = await studioEnquiryDal.listForFollowUps(
    studioId,
    dateKeyToDate(today),
    tomorrow,
    tomorrow,
  );
  let due = 0;
  for (const enquiry of enquiries) {
    for (const followUp of enquiry.followUps ?? []) {
      if (followUp.status === "scheduled" && followUp.dueAt < tomorrow)
        due += 1;
    }
  }
  return due;
}

// ---------------------------------------------------------------------------
// Quick quote
// ---------------------------------------------------------------------------

/**
 * Builds a quotation from the enquiry's details and the studio's defaults,
 * marks it sent, moves the lead to "Quote sent" and can schedule the first
 * follow-up. Returns the client link to share.
 */
export async function sendQuickQuote(
  userId: string,
  enquiryId: string,
  input: QuickQuoteInput,
) {
  const studio = await requireStudio(userId);
  const enquiry = await requireEnquiry(studio.id, enquiryId);
  const settings = getQuoteSettings(studio);
  const shootType = enquiry.shootType ?? "other";
  const earlier = await studioQuotationDal.listForEnquiries(studio.id, [
    enquiry.id,
  ]);
  const revision =
    Math.max(0, ...earlier.map((quote) => quote.revision ?? 1)) + 1;
  const baseTitle =
    shootType === "other"
      ? `${enquiry.name} – photography`
      : `${enquiry.name} – ${shootTypeLabels[shootType]}`;

  const draft = await createQuotation(userId, {
    title:
      revision > 1 ? `${baseTitle} (revised quote ${revision})` : baseTitle,
    clientName: enquiry.name,
    clientPhone: enquiry.contact,
    clientEmail: enquiry.email,
    shootType,
    eventDate: enquiry.eventDate ? dateToKey(enquiry.eventDate) : null,
    venue: enquiry.venue,
    enquiryId: enquiry.id,
    items: input.items,
    discount: input.discount,
    taxPercent: input.taxPercent,
    validUntil: addDays(todayKey(), settings.validDays),
    paymentPolicy: settings.paymentPolicy,
    terms: settings.terms,
  });

  const quotation =
    (await studioQuotationDal.update(studio.id, draft.id, {
      status: "sent",
      revision,
    })) ?? draft;
  await studioQuotationDal.supersedeOthers(studio.id, enquiry.id, quotation.id);

  if (input.saveAsTemplate) {
    await saveQuoteTemplate(studio.id, {
      name: input.saveAsTemplate,
      items: input.items,
      discount: input.discount,
    });
  }

  if (enquiry.status === "new") {
    await studioEnquiryDal.update(studio.id, enquiry.id, {
      status: "proposal_sent",
    });
  }

  if (input.followUpOn && !CLOSED.has(enquiry.status)) {
    await studioEnquiryDal.addFollowUp(
      studio.id,
      enquiry.id,
      toFollowUp({
        date: input.followUpOn,
        time: null,
        mode: "call",
        note:
          revision > 1
            ? `Follow up on revised quote ${revision}`
            : "Follow up on the quotation",
      }),
    );
  }

  return {
    id: quotation.id,
    token: quotation.token,
    total: quotationTotals(quotation).total,
  };
}

// ---------------------------------------------------------------------------
// Quote templates
// ---------------------------------------------------------------------------

const MAX_TEMPLATES = 30;

/** Saves (or replaces, by name) a reusable quote. */
async function saveQuoteTemplate(
  studioId: string,
  template: Omit<StudioQuoteTemplate, "id">,
) {
  const studio = await collections.studio.findOne(
    { _id: studioId },
    { projection: { quoteTemplates: 1 } },
  );
  const others = (studio?.quoteTemplates ?? []).filter(
    (row) => row.name.toLowerCase() !== template.name.toLowerCase(),
  );
  if (others.length >= MAX_TEMPLATES) {
    throw new BadRequestError(
      `You can keep up to ${MAX_TEMPLATES} templates. Delete one first.`,
    );
  }
  await collections.studio.updateOne(
    { _id: studioId },
    {
      $set: {
        quoteTemplates: [...others, { id: newId(), ...template }],
        updatedAt: new Date(),
      },
    },
  );
}

export async function deleteQuoteTemplate(userId: string, templateId: string) {
  const studio = await requireStudio(userId);
  await collections.studio.updateOne(
    { _id: studio.id },
    {
      $pull: { quoteTemplates: { id: templateId } },
      $set: { updatedAt: new Date() },
    },
  );
}

// ---------------------------------------------------------------------------
// Booking
// ---------------------------------------------------------------------------

/**
 * Books a lead in one step: creates the project from its latest quotation
 * (or the enquiry itself), sets the package value and event date, records an
 * advance and attaches the quote, so the project starts mostly filled in.
 */
export async function bookEnquiry(
  userId: string,
  enquiryId: string,
  input: EnquiryBookInput,
) {
  const studio = await requireStudio(userId);
  const enquiry = await requireEnquiry(studio.id, enquiryId);

  // The quote the client accepted wins; otherwise the latest live revision.
  const quotes = (
    await studioQuotationDal.listForEnquiries(studio.id, [enquiry.id])
  ).filter((row) => row.status !== "declined");
  const quote =
    quotes.find((row) => row.status === "accepted") ?? quotes[0] ?? null;

  const booked = quote
    ? await projectForQuotation(studio.id, quote)
    : await projectForEnquiry(studio.id, enquiry);

  // Someone (or another tab) booked it already: don't record the advance
  // or overwrite anything a second time.
  if (!booked.created) return booked.project;
  let project = booked.project;

  if (quote) {
    if (quote.status !== "accepted") {
      await studioQuotationDal.update(studio.id, quote.id, {
        status: "accepted",
      });
    }
    project =
      (await studioProjectDal.update(studio.id, project.id, {
        quoteDocument: {
          url: `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}/q/${quote.token}`,
          fileName: null,
          fileId: null,
          kind: "link",
          updatedAt: new Date(),
        },
      })) ?? project;
  }

  if (input.totalValue !== null) {
    project =
      (await studioProjectDal.update(studio.id, project.id, {
        totalValue: input.totalValue,
      })) ?? project;
  }

  if (input.eventDate && project.events.length === 0) {
    await studioProjectDal.addEvent(studio.id, project.id, {
      id: newId(),
      name: project.type === "other" ? "Shoot" : "Main event",
      date: dateKeyToDate(input.eventDate),
      startTime: null,
      endTime: null,
      venue: enquiry.venue,
      crewNeeded: 1,
      crew: [],
    });
  }

  if (input.advance) {
    await createTransaction(userId, {
      kind: "payment",
      projectId: project.id,
      memberId: null,
      category: null,
      mode: input.advanceMode,
      amount: input.advance,
      date: todayKey(),
      description: "Advance at booking",
    });
  }

  await studioEnquiryDal.update(studio.id, enquiry.id, {
    status: "booked",
    projectId: project.id,
  });
  await studioEnquiryDal.clearScheduledFollowUps(studio.id, enquiry.id);

  return project;
}
