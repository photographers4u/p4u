import "server-only";

import type { EnquiryQuoteSummary } from "@/components/studio/enquiry-row-actions";

import {
  enquiryStatusLabels,
  formatDay,
  memberRoleLabels,
  quotationTotals,
  shootTypeLabels,
} from "@/lib/studio";
import { studioCan } from "@/lib/studio-permissions";
import { collections } from "@/server/db";
import {
  type StudioRecord,
  studioEnquiryDal,
  studioMemberDal,
} from "@/server/db/dal/studio";
import { studioQuotationDal } from "@/server/db/dal/studio-ops";
import {
  getStudioByOwner,
  listStudioMemberships,
  type StudioAccess,
} from "@/server/services/studio";
import { countDueFollowUps } from "@/server/services/studio-pipeline";

/**
 * Read models shared by the Studio web pages and the Android app's
 * /api/mobile endpoints, so both show the same numbers.
 */

/** Every quotation per enquiry, newest first. */
export async function getEnquiryQuoteSummaries(
  studioId: string,
  enquiryIds: string[],
) {
  const quotes = new Map<string, EnquiryQuoteSummary[]>();
  for (const quote of await studioQuotationDal.listForEnquiries(
    studioId,
    enquiryIds,
  )) {
    if (!quote.enquiryId) continue;
    quotes.set(quote.enquiryId, [
      ...(quotes.get(quote.enquiryId) ?? []),
      {
        id: quote.id,
        token: quote.token,
        number: quote.number,
        total: quotationTotals(quote).total,
        status: quote.status,
        revision: quote.revision ?? 1,
        createdAt: quote.createdAt,
        items: quote.items.map(({ description, quantity, unitPrice }) => ({
          description,
          quantity,
          unitPrice,
        })),
        discount: quote.discount,
        taxPercent: quote.taxPercent,
      },
    ]);
  }
  return quotes;
}

/** Open quotes across the studio (not just the page shown). */
export async function getQuotationTotals(studioId: string) {
  const [live, count] = await Promise.all([
    studioQuotationDal.listAwaiting(studioId),
    studioQuotationDal.count(studioId),
  ]);
  return {
    awaitingCount: live.length,
    awaitingTotal: live.reduce((sum, q) => sum + quotationTotals(q).total, 0),
    count,
  };
}

/** Open leads without a project, for the "schedule a follow-up" picker. */
export async function getFollowUpClients(studioId: string) {
  const openLeads = await studioEnquiryDal.listOpen(studioId);
  return openLeads
    .filter((lead) => !lead.projectId)
    .sort((a, b) => b.receivedAt.getTime() - a.receivedAt.getTime())
    .map((lead) => ({
      id: lead.id,
      name: lead.name,
      contact: lead.contact,
      detail: [
        lead.shootType && shootTypeLabels[lead.shootType],
        lead.eventDate && formatDay(lead.eventDate, "short"),
        enquiryStatusLabels[lead.status],
      ]
        .filter(Boolean)
        .join(" · "),
    }));
}

/** Project names by id, limited to one studio. */
export async function getProjectNames(studioId: string, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return {} as Record<string, string>;
  const projects = await collections.studioProject
    .find({ _id: { $in: unique }, studioId }, { projection: { name: 1 } })
    .toArray();
  return Object.fromEntries(projects.map((p) => [p._id, p.name])) as Record<
    string,
    string
  >;
}

/** Recent projects for pickers (Contact Sheets, etc.). */
export async function getProjectPicker(studioId: string, limit = 200) {
  const projects = await collections.studioProject
    .find({ studioId }, { projection: { name: 1, clientName: 1 } })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  return projects.map((p) => ({
    id: p._id,
    name: p.name,
    clientName: p.clientName,
  }));
}

/** Sidebar shell: badges, listing state and the studio switcher list. */
export async function getStudioShell(userId: string, access: StudioAccess) {
  const { studio } = access;
  const runsBusiness = studioCan(access.role, "studio.manage");
  const [openRequests, photographer, dueFollowUps, own, memberships] =
    await Promise.all([
      runsBusiness
        ? collections.studioClientRequest.countDocuments({
            studioId: studio.id,
            status: "open",
          })
        : 0,
      collections.photographer.findOne(
        { userId },
        {
          projection: { status: 1, isPublished: 1, slug: 1, locationCity: 1 },
        },
      ),
      runsBusiness ? countDueFollowUps(studio.id) : 0,
      getStudioByOwner(userId),
      listStudioMemberships(userId),
    ]);
  const studios = [
    ...(own
      ? [
          {
            id: own.id,
            name: own.name,
            role: "owner" as const,
            isOwnStudio: true,
          },
        ]
      : []),
    ...memberships.map((m) => ({
      id: m.studio.id,
      name: m.studio.name,
      role: m.role,
      isOwnStudio: false,
    })),
  ];
  const approved =
    !!photographer &&
    (photographer.status === "approved" || photographer.isPublished);
  return {
    badges: { requests: openRequests, followUps: dueFollowUps },
    studios,
    listing: photographer
      ? {
          approved,
          status: photographer.status,
          city: photographer.locationCity ?? null,
          slug:
            approved && photographer.isPublished
              ? (photographer.slug ?? null)
              : null,
        }
      : null,
  };
}

/** Reviews page: the owner's public rating next to the review list. */
export async function getStudioRating(studio: StudioRecord) {
  const photographer = await collections.photographer.findOne(
    { userId: studio.ownerId },
    { projection: { slug: 1, isPublished: 1, ratingAvg: 1, ratingCount: 1 } },
  );
  return {
    slug: photographer?.slug ?? null,
    isPublished: !!photographer?.isPublished,
    average: photographer?.ratingAvg ?? null,
    count: photographer?.ratingCount ?? 0,
  };
}

/** Settings → Team access rows. */
export async function getTeamAccessRows(studioId: string) {
  const members = await studioMemberDal.list(studioId);
  return members
    .filter((member) => !member.isOwner && member.inviteStatus !== "declined")
    .map((member) => ({
      id: member.id,
      name: member.name,
      jobLabel: memberRoleLabels[member.role] ?? member.role,
      phone: member.phone || null,
      accessLevel: member.accessLevel ?? "none",
      linked: !!member.p4uUserId,
      pendingInvite:
        !!member.inviteStatus && member.inviteStatus !== "accepted",
      fromP4uInvite: !!member.inviteStatus,
    }));
}
