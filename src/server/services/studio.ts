import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { ADMIN_PANEL_ROLES } from "@/lib/admin-role";
import { getContactEmail, normalizePhoneNumber } from "@/lib/phone";
import { captureServerEvent } from "@/lib/posthog-server";
import {
  addDays,
  dateKeyToDate,
  dateToKey,
  followUpModeLabels,
  formatDay,
  isMemberActive,
  nextFollowUp,
  startOfWeek,
  todayKey,
} from "@/lib/studio";
import {
  ACTIVE_STUDIO_COOKIE,
  type StudioAccessLevel,
  type StudioPermission,
  type StudioRole,
  studioCan,
  studioHomeFor,
} from "@/lib/studio-permissions";
import { getAuthSession } from "@/server/auth/session";
import { collections } from "@/server/db";
import {
  type EnquiryListFilters,
  type ProjectListFilters,
  type StudioEnquiryRecord,
  type StudioMemberRecord,
  type StudioProjectRecord,
  type StudioRecord,
  studioDal,
  studioEnquiryDal,
  studioMemberDal,
  studioProjectDal,
} from "@/server/db/dal/studio";
import {
  studioClientRequestDal,
  studioDataRecordDal,
  studioTaskDal,
  studioTransactionDal,
} from "@/server/db/dal/studio-ops";
import { newId } from "@/server/db/helpers/base-column";
import {
  claimProjectLink,
  releaseProjectLink,
  unlinkDeletedProject,
} from "@/server/services/studio-project-link";

/** Received / payouts / expenses dated within `[fromKey, toKey)`. */
async function getMoneyForRange(
  studioId: string,
  fromKey: string,
  toKey: string,
) {
  const rows = await studioTransactionDal.listBetween(
    studioId,
    dateKeyToDate(fromKey),
    dateKeyToDate(toKey),
  );
  const totals = { received: 0, spent: 0 };
  for (const row of rows) {
    if (row.kind === "payment") totals.received += row.amount;
    else totals.spent += row.amount;
  }
  return totals;
}

import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { isDuplicateKeyError, toRecord } from "@/server/db/helpers/mongo";
import type { StudioProjectDoc, StudioProjectEvent } from "@/server/db/schema";
import type {
  EnquiryInput,
  EnquiryStatus,
  MemberInput,
  ProjectDeliverable,
  ProjectEventInput,
  ProjectInput,
  ProjectPaymentsInput,
  ProjectTeamEntry,
  StudioInput,
} from "@/zod/schema/studio";

export type {
  StudioEnquiryRecord,
  StudioMemberRecord,
  StudioProjectRecord,
  StudioRecord,
};

type StudioUser = { id: string; name: string; email: string };

// ---------------------------------------------------------------------------
// Workspace
// ---------------------------------------------------------------------------

export const getStudioByOwner = cache((ownerId: string) =>
  studioDal.getByOwner(ownerId),
);

export type StudioAccess = {
  studio: StudioRecord;
  role: StudioRole;
  /** Their roster entry; null for the owner. */
  member: StudioMemberRecord | null;
  isOwnStudio: boolean;
};

/** Header the Android app sends instead of the active-studio cookie. */
export const ACTIVE_STUDIO_HEADER = "x-p4u-studio";

async function activeStudioCookie() {
  try {
    const { cookies, headers } = await import("next/headers");
    const fromCookie = (await cookies()).get(ACTIVE_STUDIO_COOKIE)?.value;
    if (fromCookie) return fromCookie;
    return (await headers()).get(ACTIVE_STUDIO_HEADER)?.trim() || null;
  } catch {
    // Outside a request (scripts, tests): no active-studio choice.
    return null;
  }
}

const LOGIN_LEVELS = ["manager", "editor", "crew"] as const;

/**
 * Studios this account works in as a team member. Members the owner gave a
 * login get linked here the first time the person signs in with the same
 * verified WhatsApp number.
 */
export const listStudioMemberships = cache(
  async (userId: string): Promise<StudioAccess[]> => {
    const user = await collections.user.findOne(
      { _id: userId },
      {
        projection: { phoneNumber: 1, phoneNumberVerified: 1 },
      },
    );
    if (!user) return [];
    if (user.phoneNumber && user.phoneNumberVerified) {
      const unlinked = await collections.studioMember
        .find(
          {
            isOwner: false,
            accessLevel: { $in: [...LOGIN_LEVELS] },
            p4uUserId: { $in: [null] },
            loginPhone: user.phoneNumber,
          },
          { projection: { _id: 1 } },
        )
        .toArray();
      for (const { _id } of unlinked) {
        try {
          await collections.studioMember.updateOne(
            { _id, p4uUserId: { $in: [null] } },
            { $set: { p4uUserId: userId, updatedAt: new Date() } },
          );
        } catch (error) {
          // Already linked to another roster entry in that studio (two rows
          // with the same phone): keep the first, skip this one.
          if ((error as { code?: number }).code !== 11000) throw error;
        }
      }
    }
    const members = await collections.studioMember
      .find({
        p4uUserId: userId,
        isOwner: false,
        accessLevel: { $in: [...LOGIN_LEVELS] },
        // P4U invites must be accepted; hand-added members have no status.
        $or: [
          { inviteStatus: { $exists: false } },
          { inviteStatus: "accepted" },
        ],
      })
      .toArray();
    if (members.length === 0) return [];
    const studios = await collections.studio
      .find({
        _id: { $in: members.map((m) => m.studioId) },
        ownerId: { $ne: userId },
      })
      .toArray();
    const byId = new Map(studios.map((s) => [s._id, toRecord(s)]));
    return members.flatMap((member) => {
      const studio = byId.get(member.studioId);
      if (!studio || !member.accessLevel || member.accessLevel === "none") {
        return [];
      }
      return [
        {
          studio,
          role: member.accessLevel,
          member: toRecord(member),
          isOwnStudio: false,
        },
      ];
    });
  },
);

/**
 * The studio this account is working in right now: the one picked in the
 * studio switcher if they still have access to it, else their own, else the
 * first studio they're a member of.
 */
export async function resolveStudioAccess(
  userId: string,
): Promise<StudioAccess | null> {
  const own =
    (await getStudioByOwner(userId)) ?? (await studioDal.getByOwner(userId));
  const wanted = await activeStudioCookie();
  if (!own || (wanted && wanted !== own.id)) {
    const memberships = await listStudioMemberships(userId);
    const picked =
      memberships.find((m) => m.studio.id === wanted) ??
      (own ? null : memberships[0]);
    if (picked) return picked;
  }
  return own
    ? { studio: own, role: "owner", member: null, isOwnStudio: true }
    : null;
}

/**
 * Access to the active studio with one permission. Without a permission it
 * asks for "studio.manage" (owner or manager), so anything not marked
 * otherwise stays closed to editors and crew.
 */
export async function requireStudioAccess(
  userId: string,
  permission: StudioPermission = "studio.manage",
) {
  const access = await resolveStudioAccess(userId);
  if (!access) throw new NotFoundError("Set up your studio first.");
  if (!studioCan(access.role, permission)) {
    throw new ForbiddenError(
      "You don't have access to this in this studio. Ask the owner.",
    );
  }
  return access;
}

export async function requireStudio(
  userId: string,
  permission: StudioPermission = "studio.manage",
) {
  return (await requireStudioAccess(userId, permission)).studio;
}

export async function getStudioPageContext(
  headers: Headers,
  permission: StudioPermission = "studio.manage",
) {
  const session = await getAuthSession({ headers });

  if (!session?.user) {
    redirect("/login?callbackUrl=/studio");
  }

  let access = await resolveStudioAccess(session.user.id);
  if (!access) {
    const created = await ensureStudioForPhotographer(session.user.id);
    if (created) {
      access = {
        studio: created,
        role: "owner",
        member: null,
        isOwnStudio: true,
      };
    }
  }
  if (!access) {
    redirect("/studio/onboarding");
  }
  if (!studioCan(access.role, permission)) {
    redirect(studioHomeFor(access.role));
  }

  return { user: session.user, studio: access.studio, access };
}

/**
 * True for accounts that belong in P4U Studio: the photographer role, or a
 * photographer profile in any state (draft, in review, live).
 */
export async function isPhotographerAccount(userId: string) {
  const [user, photographer] = await Promise.all([
    collections.user.findOne({ _id: userId }, { projection: { role: 1 } }),
    collections.photographer.findOne({ userId }, { projection: { _id: 1 } }),
  ]);
  return user?.role === "photographer" || !!photographer;
}

/**
 * Maps an account to its Studio workspace: returns the existing one, or
 * creates it for photographer accounts (from the profile's name and phone,
 * falling back to the account name). `force` creates it for any account,
 * e.g. someone who just chose to become a photographer.
 * Returns `null` for non-photographers when not forced.
 */
/**
 * Turns an account into a photographer account: sets the `photographer`
 * role (unless it's an admin/sales account) and makes sure it has a Studio.
 * Called when someone signs up or opts in as a photographer.
 */
export async function becomePhotographer(userId: string) {
  const { modifiedCount } = await collections.user.updateOne(
    { _id: userId, role: { $nin: ["photographer", ...ADMIN_PANEL_ROLES] } },
    { $set: { role: "photographer", updatedAt: new Date() } },
  );
  const studio = await ensureStudioForPhotographer(userId, { force: true });

  // Only the first time: the page that calls this reloads on every visit.
  if (modifiedCount > 0) {
    await captureServerEvent({
      userId,
      event: "photographer_signed_up",
      studio: studio ? { id: studio.id, name: studio.name } : null,
      actingUser: true,
    });
  }
  return studio;
}

export async function ensureStudioForPhotographer(
  userId: string,
  { force = false }: { force?: boolean } = {},
): Promise<StudioRecord | null> {
  const existing = await studioDal.getByOwner(userId);
  if (existing) return existing;

  const [owner, photographer] = await Promise.all([
    collections.user.findOne(
      { _id: userId },
      { projection: { name: 1, email: 1, role: 1, phoneNumber: 1 } },
    ),
    collections.photographer.findOne(
      { userId },
      { projection: { _id: 1, name: 1 } },
    ),
  ]);
  if (!owner) return null;
  if (!force && !photographer && owner.role !== "photographer") return null;

  const contact = photographer
    ? await collections.photographerContact.findOne(
        { photographerId: photographer._id },
        { projection: { phone: 1 } },
      )
    : null;

  try {
    return await createStudio(
      {
        id: userId,
        name: owner.name ?? photographer?.name ?? "Photographer",
        email: getContactEmail(owner.email),
      },
      {
        name: photographer?.name ?? owner.name ?? "My studio",
        kind: "solo",
        phone: contact?.phone ?? owner.phoneNumber ?? null,
        city: null,
      },
    );
  } catch (error) {
    // Created concurrently (e.g. by a first enquiry); use that one.
    if (error instanceof ConflictError) return studioDal.getByOwner(userId);
    throw error;
  }
}

export async function createStudio(user: StudioUser, input: StudioInput) {
  try {
    const studio = await studioDal.create({ ownerId: user.id, ...input });
    // Prefer the photographer profile name: the account name is often just
    // derived from the email address at sign-up.
    const photographer = await collections.photographer.findOne(
      { userId: user.id },
      { projection: { name: 1 } },
    );

    await studioMemberDal.create(studio.id, {
      name: photographer?.name?.trim() || user.name || input.name,
      role: "photographer",
      type: "in_house",
      phone: input.phone,
      email: getContactEmail(user.email) || null,
      dayRate: null,
      isOwner: true,
    });

    return studio;
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new ConflictError("Your studio is already set up.");
    }
    throw error;
  }
}

export async function updateStudio(userId: string, input: StudioInput) {
  const studio = await requireStudio(userId, "settings.manage");
  return studioDal.update(studio.id, input);
}

// ---------------------------------------------------------------------------
// Team
// ---------------------------------------------------------------------------

export async function listMembers(userId: string) {
  const { studio, role } = await requireStudioAccess(userId, "projects.view");
  const members = await studioMemberDal.list(studio.id);
  // Day rates are money: only the owner and managers see them.
  return studioCan(role, "studio.manage")
    ? members
    : members.map((member) => ({ ...member, dayRate: null }));
}

/**
 * Gives (or takes away) a team member's Studio login. They sign in with
 * WhatsApp OTP on the number on their roster entry, or with their P4U
 * account if they were invited from Photographers4U.
 */
export async function setMemberAccess(
  userId: string,
  memberId: string,
  accessLevel: StudioAccessLevel,
) {
  const studio = await requireStudio(userId, "team.manage");
  const member = await collections.studioMember.findOne({
    _id: memberId,
    studioId: studio.id,
  });
  if (!member) throw new NotFoundError("Team member not found.");
  if (member.isOwner) {
    throw new BadRequestError("You're the owner; you always have full access.");
  }
  if (member.inviteStatus && member.inviteStatus !== "accepted") {
    throw new BadRequestError(
      "They haven't accepted your invite yet. Give access once they do.",
    );
  }
  const loginPhone = member.phone ? normalizePhoneNumber(member.phone) : null;
  if (accessLevel !== "none" && !loginPhone && !member.p4uUserId) {
    throw new BadRequestError(
      "Add their WhatsApp number first; that's what they log in with.",
    );
  }
  await collections.studioMember.updateOne(
    { _id: memberId, studioId: studio.id },
    {
      $set: {
        accessLevel,
        loginPhone,
        updatedAt: new Date(),
      },
    },
  );
  return { accessLevel, loginPhone };
}

export async function createMember(userId: string, input: MemberInput) {
  const studio = await requireStudio(userId, "team.manage");
  return studioMemberDal.create(studio.id, { ...input, isOwner: false });
}

export async function updateMember(
  userId: string,
  memberId: string,
  input: MemberInput,
) {
  const studio = await requireStudio(userId, "team.manage");
  const member = await studioMemberDal.update(studio.id, memberId, input);

  if (!member) throw new NotFoundError("Team member not found.");
  await syncLoginIdentity(studio.id, member);
  return member;
}

/**
 * A member with a login signs in with the WhatsApp number on their roster
 * entry. When the owner changes it, the login follows, and an account
 * linked through the old number loses access. P4U invites keep their
 * link: that account was chosen explicitly.
 */
async function syncLoginIdentity(studioId: string, member: StudioMemberRecord) {
  if (!member.accessLevel || member.accessLevel === "none") return;
  const loginPhone = member.phone ? normalizePhoneNumber(member.phone) : null;
  if (loginPhone === (member.loginPhone ?? null)) return;
  const invited = !!member.inviteStatus;
  await collections.studioMember.updateOne(
    { _id: member.id, studioId },
    {
      $set: { loginPhone, updatedAt: new Date() },
      ...(invited ? {} : { $unset: { p4uUserId: "" } }),
    },
  );
}

export async function deleteMember(userId: string, memberId: string) {
  const studio = await requireStudio(userId, "team.manage");
  const member = await studioMemberDal.delete(studio.id, memberId);

  if (!member) {
    throw new NotFoundError(
      "Team member not found (the owner can't be removed).",
    );
  }

  await Promise.all([
    studioTaskDal.unassignMember(studio.id, memberId),
    studioClientRequestDal.unassignMember(studio.id, memberId),
    studioDataRecordDal.deleteByMember(studio.id, memberId),
  ]);
  return member;
}

// ---------------------------------------------------------------------------
// Enquiries
// ---------------------------------------------------------------------------

async function assertAssignee(studioId: string, memberId: string | null) {
  if (memberId && !(await studioMemberDal.exists(studioId, memberId))) {
    throw new BadRequestError("Pick someone from your team.");
  }
}

function toEnquiryFields(input: EnquiryInput) {
  const { receivedOn, eventDate, ...rest } = input;

  return {
    ...rest,
    receivedAt: dateKeyToDate(receivedOn),
    eventDate: eventDate ? dateKeyToDate(eventDate) : null,
  };
}

export async function listEnquiries(
  userId: string,
  filters: EnquiryListFilters,
) {
  const studio = await requireStudio(userId);
  return studioEnquiryDal.list(studio.id, filters);
}

export async function createEnquiry(userId: string, input: EnquiryInput) {
  const studio = await requireStudio(userId);
  await assertAssignee(studio.id, input.assignedTo);

  return studioEnquiryDal.create(studio.id, {
    ...toEnquiryFields(input),
    projectId: null,
  });
}

export async function updateEnquiry(
  userId: string,
  enquiryId: string,
  input: EnquiryInput,
) {
  const studio = await requireStudio(userId);
  await assertAssignee(studio.id, input.assignedTo);
  const enquiry = await studioEnquiryDal.update(
    studio.id,
    enquiryId,
    toEnquiryFields(input),
  );

  if (!enquiry) throw new NotFoundError("Enquiry not found.");
  // Same rule as setEnquiryStatus: a closed lead has nothing to follow up.
  if (input.status === "booked" || input.status === "lost") {
    await studioEnquiryDal.clearScheduledFollowUps(studio.id, enquiryId);
  }
  return enquiry;
}

export async function setEnquiryStatus(
  userId: string,
  enquiryId: string,
  status: EnquiryStatus,
) {
  const studio = await requireStudio(userId);
  const enquiry = await studioEnquiryDal.update(studio.id, enquiryId, {
    status,
  });

  if (!enquiry) throw new NotFoundError("Enquiry not found.");
  // A closed lead has nothing left to follow up on.
  if (status === "booked" || status === "lost") {
    await studioEnquiryDal.clearScheduledFollowUps(studio.id, enquiryId);
  }
  return enquiry;
}

export async function deleteEnquiry(userId: string, enquiryId: string) {
  const studio = await requireStudio(userId);
  const enquiry = await studioEnquiryDal.delete(studio.id, enquiryId);

  if (!enquiry) throw new NotFoundError("Enquiry not found.");
  return enquiry;
}

/**
 * Books an enquiry: creates a project carrying over the client details (and
 * a first event when the enquiry had a date), then marks it booked.
 */
export async function convertEnquiryToProject(
  userId: string,
  enquiryId: string,
) {
  const studio = await requireStudio(userId);
  const enquiry = await studioEnquiryDal.get(studio.id, enquiryId);

  if (!enquiry) throw new NotFoundError("Enquiry not found.");
  return (await projectForEnquiry(studio.id, enquiry)).project;
}

type EnquiryRecord = NonNullable<
  Awaited<ReturnType<typeof studioEnquiryDal.get>>
>;

/**
 * The enquiry's project, created exactly once even under double clicks.
 * `created` tells the caller whether this call made it (and so may record
 * one-off things like the advance).
 */
export async function projectForEnquiry(
  studioId: string,
  enquiry: EnquiryRecord,
) {
  const projectId = newId();
  const claim = await claimProjectLink(
    collections.studioEnquiry,
    studioId,
    enquiry.id,
    projectId,
  );
  if (!claim.claimed) {
    const existing = await studioProjectDal.get(
      studioId,
      claim.existingProjectId,
    );
    if (!existing) throw new NotFoundError("Project not found.");
    return { project: existing, created: false };
  }

  try {
    const type = enquiry.shootType ?? "other";
    const project = await studioProjectDal.create(
      studioId,
      {
        name: enquiry.name,
        type,
        clientName: enquiry.name,
        clientPhone: enquiry.contact,
        clientEmail: enquiry.email,
        status: "active",
        contractStatus: "pending",
        totalValue: enquiry.budget,
        notes: enquiry.notes,
        enquiryId: enquiry.id,
        events: enquiry.eventDate
          ? [
              {
                id: newId(),
                name: type === "other" ? "Shoot" : "Main event",
                date: enquiry.eventDate,
                startTime: null,
                endTime: null,
                venue: enquiry.venue,
                crewNeeded: 1,
                crew: [],
              },
            ]
          : [],
      },
      projectId,
    );
    await studioEnquiryDal.update(studioId, enquiry.id, { status: "booked" });
    await studioEnquiryDal.clearScheduledFollowUps(studioId, enquiry.id);
    return { project, created: true };
  } catch (error) {
    await releaseProjectLink(
      collections.studioEnquiry,
      studioId,
      enquiry.id,
      projectId,
    );
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Projects & events
// ---------------------------------------------------------------------------

export async function listProjects(
  userId: string,
  filters: ProjectListFilters,
) {
  const { studio, role } = await requireStudioAccess(userId, "projects.view");
  const [rows, counts] = await Promise.all([
    studioProjectDal.list(studio.id, filters),
    studioProjectDal.countByStatus(studio.id),
  ]);
  // Editors work on projects but don't see what the client pays.
  const projects = studioCan(role, "studio.manage")
    ? rows
    : rows.map((project) => ({
        ...project,
        totalValue: null,
        taxPercent: 0,
        paymentSplits: [],
        clientPhone: null,
        clientEmail: null,
      }));

  return { projects, counts };
}

export async function getProject(userId: string, projectId: string) {
  const studio = await requireStudio(userId);
  return studioProjectDal.get(studio.id, projectId);
}

export async function createProject(userId: string, input: ProjectInput) {
  const studio = await requireStudio(userId);
  return studioProjectDal.create(studio.id, {
    ...input,
    contractStatus: "pending",
    enquiryId: null,
    events: [],
  });
}

export async function updateProject(
  userId: string,
  projectId: string,
  input: ProjectInput,
) {
  const studio = await requireStudio(userId);
  const project = await studioProjectDal.update(studio.id, projectId, input);

  if (!project) throw new NotFoundError("Project not found.");
  return project;
}

export async function setProjectWhatsappGroup(
  userId: string,
  projectId: string,
  url: string | null,
) {
  const studio = await requireStudio(userId);
  const result = await collections.studioProject.updateOne(
    { _id: projectId, studioId: studio.id },
    { $set: { whatsappGroupUrl: url, updatedAt: new Date() } },
  );

  if (result.matchedCount === 0) throw new NotFoundError("Project not found.");
}

export async function setProjectTeam(
  userId: string,
  projectId: string,
  team: ProjectTeamEntry[],
) {
  if (new Set(team.map((entry) => entry.id)).size !== team.length) {
    throw new BadRequestError("Each team entry needs its own id.");
  }

  const studio = await requireStudio(userId);
  const memberIds = [
    ...new Set(
      team.flatMap((entry) => (entry.memberId ? [entry.memberId] : [])),
    ),
  ];
  const known = new Set(
    memberIds.length
      ? (await studioMemberDal.getMany(studio.id, memberIds)).map((m) => m.id)
      : [],
  );
  // Someone removed from the roster (or not in this studio) stays on the
  // client list by name only.
  const cleaned = team.map((entry) =>
    entry.memberId && !known.has(entry.memberId)
      ? { ...entry, memberId: null }
      : entry,
  );

  const result = await collections.studioProject.updateOne(
    { _id: projectId, studioId: studio.id },
    { $set: { clientTeam: cleaned, updatedAt: new Date() } },
  );

  if (result.matchedCount === 0) throw new NotFoundError("Project not found.");
}

export async function setProjectPayments(
  userId: string,
  projectId: string,
  input: ProjectPaymentsInput,
) {
  if (input.splits) {
    const ids = new Set(input.splits.map((split) => split.id));
    if (ids.size !== input.splits.length) {
      throw new BadRequestError("Each payment split needs its own id.");
    }
  }

  const set: Partial<StudioProjectDoc> = { updatedAt: new Date() };
  if (input.totalValue !== undefined) set.totalValue = input.totalValue;
  if (input.taxPercent !== undefined) set.taxPercent = input.taxPercent;
  if (input.visible !== undefined) set.paymentsVisible = input.visible;
  if (input.splits !== undefined) set.paymentSplits = input.splits;

  const studio = await requireStudio(userId);
  const result = await collections.studioProject.updateOne(
    { _id: projectId, studioId: studio.id },
    { $set: set },
  );

  if (result.matchedCount === 0) throw new NotFoundError("Project not found.");
}

export async function setProjectDeliverables(
  userId: string,
  projectId: string,
  items: ProjectDeliverable[],
) {
  const ids = new Set(items.map((item) => item.id));
  if (ids.size !== items.length) {
    throw new BadRequestError("Each deliverable needs its own id.");
  }

  const studio = await requireStudio(userId);
  const result = await collections.studioProject.updateOne(
    { _id: projectId, studioId: studio.id },
    { $set: { deliverables: items, updatedAt: new Date() } },
  );

  if (result.matchedCount === 0) throw new NotFoundError("Project not found.");
}

export async function deleteProject(userId: string, projectId: string) {
  const studio = await requireStudio(userId);
  const project = await studioProjectDal.delete(studio.id, projectId);

  if (!project) throw new NotFoundError("Project not found.");

  await Promise.all([
    studioTransactionDal.detachProject(studio.id, projectId),
    studioTaskDal.detachProject(studio.id, projectId),
    studioClientRequestDal.deleteByProject(studio.id, projectId),
    studioDataRecordDal.deleteByProject(studio.id, projectId),
    collections.studioDelivery.deleteOne({ studioId: studio.id, projectId }),
    // Lets the enquiry/quote be booked again instead of pointing at nothing.
    unlinkDeletedProject(studio.id, projectId),
  ]);
  return project;
}

/**
 * Event input -> stored fields. End before start is allowed: receptions often
 * run past midnight. Only fields the caller sent are returned, so a partial
 * editor never wipes the rest.
 */
function toEventFields(input: ProjectEventInput) {
  const { crewSizes, crewNeeded, mapsUrl, contactNumber, notes, ...rest } =
    input;
  const fields: Omit<Partial<StudioProjectEvent>, "id" | "crew"> = {
    ...rest,
    date: dateKeyToDate(input.date),
  };

  if (crewSizes !== undefined) {
    const sizes = Object.fromEntries(
      Object.entries(crewSizes).filter(([, count]) => (count ?? 0) > 0),
    );
    fields.crewSizes = sizes;
    fields.crewNeeded = Object.values(sizes).reduce(
      (sum, count) => sum + (count ?? 0),
      0,
    );
  } else if (crewNeeded !== undefined) {
    fields.crewNeeded = crewNeeded;
  }
  if (mapsUrl !== undefined) fields.mapsUrl = mapsUrl || null;
  if (contactNumber !== undefined) fields.contactNumber = contactNumber || null;
  if (notes !== undefined) fields.notes = notes || null;

  return fields;
}

export async function addProjectEvent(
  userId: string,
  projectId: string,
  input: ProjectEventInput,
) {
  const studio = await requireStudio(userId);
  const event: StudioProjectEvent = {
    name: input.name,
    date: dateKeyToDate(input.date),
    startTime: null,
    endTime: null,
    venue: null,
    crewNeeded: 0,
    ...toEventFields(input),
    id: newId(),
    crew: [],
  };

  if (!(await studioProjectDal.addEvent(studio.id, projectId, event))) {
    throw new NotFoundError("Project not found.");
  }
  return event;
}

export async function updateProjectEvent(
  userId: string,
  projectId: string,
  eventId: string,
  input: ProjectEventInput,
) {
  const studio = await requireStudio(userId);
  const updated = await studioProjectDal.updateEvent(
    studio.id,
    projectId,
    eventId,
    toEventFields(input),
  );

  if (!updated) throw new NotFoundError("Event not found.");
}

export async function deleteProjectEvent(
  userId: string,
  projectId: string,
  eventId: string,
) {
  const studio = await requireStudio(userId);

  if (!(await studioProjectDal.deleteEvent(studio.id, projectId, eventId))) {
    throw new NotFoundError("Event not found.");
  }
}

export async function setProjectEventCrew(
  userId: string,
  projectId: string,
  eventId: string,
  memberIds: string[],
) {
  const studio = await requireStudio(userId);
  const uniqueIds = [...new Set(memberIds)];
  const members = await studioMemberDal.getMany(studio.id, uniqueIds);

  if (members.length !== uniqueIds.length) {
    throw new BadRequestError("Some of those people aren't on your team.");
  }

  // People with a pending or declined invite can't be newly assigned; anyone
  // already on the event may stay (so removing them still works).
  const inactive = members.filter((member) => !isMemberActive(member));
  if (inactive.length) {
    const project = await studioProjectDal.get(studio.id, projectId);
    const current = new Set(
      project?.events
        .find((event) => event.id === eventId)
        ?.crew.map((crew) => crew.memberId) ?? [],
    );
    const blocked = inactive.find((member) => !current.has(member.id));
    if (blocked) {
      throw new BadRequestError(
        `${blocked.name} hasn't accepted your team invite yet.`,
      );
    }
  }

  const updated = await studioProjectDal.updateEvent(
    studio.id,
    projectId,
    eventId,
    {
      crew: members.map((member) => ({
        memberId: member.id,
        role: member.role,
      })),
    },
  );

  if (!updated) throw new NotFoundError("Event not found.");
}

// ---------------------------------------------------------------------------
// Schedule
// ---------------------------------------------------------------------------

export type ScheduledEvent = StudioProjectEvent & {
  dateKey: string;
  projectId: string;
  projectName: string;
  projectType: StudioProjectRecord["type"];
  clientName: string;
  openSlots: number;
};

function flattenEvents(
  projects: StudioProjectRecord[],
  fromKey: string,
  toKey: string,
): ScheduledEvent[] {
  return projects
    .flatMap((project) =>
      project.events.map((event) => ({
        ...event,
        dateKey: dateToKey(event.date),
        projectId: project.id,
        projectName: project.name,
        projectType: project.type,
        clientName: project.clientName,
        openSlots: Math.max(0, event.crewNeeded - event.crew.length),
      })),
    )
    .filter((event) => event.dateKey >= fromKey && event.dateKey < toKey)
    .sort(
      (a, b) =>
        a.dateKey.localeCompare(b.dateKey) ||
        (a.startTime ?? "").localeCompare(b.startTime ?? ""),
    );
}

/** Every event in `[fromKey, toKey)` across non-archived projects. */
export async function getScheduledEvents(
  studioId: string,
  fromKey: string,
  toKey: string,
) {
  const projects = await studioProjectDal.listWithEventsBetween(
    studioId,
    dateKeyToDate(fromKey),
    dateKeyToDate(toKey),
  );
  return flattenEvents(projects, fromKey, toKey);
}

export async function getScheduleData(
  userId: string,
  fromKey: string,
  toKey: string,
) {
  const { studio, role, member } = await requireStudioAccess(
    userId,
    "schedule.view",
  );
  const today = todayKey();
  const [allEvents, allUpcoming, allMembers] = await Promise.all([
    getScheduledEvents(studio.id, fromKey, toKey),
    getScheduledEvents(studio.id, today, addDays(today, 180)),
    studioMemberDal.list(studio.id),
  ]);
  // Crew see only the shoots they're on.
  const mine = <T extends { crew: { memberId: string }[] }>(rows: T[]) =>
    role === "crew"
      ? rows.filter((row) => row.crew.some((c) => c.memberId === member?.id))
      : rows;
  const events = mine(allEvents);
  const upcoming = role === "crew" ? [] : allUpcoming;
  const members =
    role === "crew"
      ? allMembers.filter((m) => m.id === member?.id)
      : allMembers;

  return {
    events,
    /** Upcoming events with open slots or nobody assigned at all. */
    unassigned: upcoming.filter(
      (event) => event.openSlots > 0 || event.crew.length === 0,
    ),
    members,
  };
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

export const dashboardRangeValues = [
  "this_month",
  "last_month",
  "quarter",
  "year",
] as const;
export type DashboardRange = (typeof dashboardRangeValues)[number];

export function getDashboardRangeKeys(range: DashboardRange, today: string) {
  const [year, month] = today.split("-").map(Number);
  const monthKey = (y: number, m: number) => {
    const date = new Date(Date.UTC(y, m - 1, 1));
    return dateToKey(date);
  };

  switch (range) {
    case "last_month":
      return { from: monthKey(year, month - 1), to: monthKey(year, month) };
    case "quarter": {
      const quarterStart = Math.floor((month - 1) / 3) * 3 + 1;
      return {
        from: monthKey(year, quarterStart),
        to: monthKey(year, quarterStart + 3),
      };
    }
    case "year":
      return { from: monthKey(year, 1), to: monthKey(year + 1, 1) };
    default:
      return { from: monthKey(year, month), to: monthKey(year, month + 1) };
  }
}

export type DashboardAction =
  | {
      kind: "request";
      id: string;
      title: string;
      detail: string;
      href: string;
    }
  | {
      kind: "task";
      id: string;
      title: string;
      detail: string;
      href: string;
    }
  | {
      kind: "reply";
      id: string;
      title: string;
      detail: string;
      href: string;
    }
  | {
      kind: "crew";
      id: string;
      title: string;
      detail: string;
      href: string;
    }
  | {
      kind: "follow_up";
      id: string;
      title: string;
      detail: string;
      href: string;
    }
  | {
      kind: "contract";
      id: string;
      title: string;
      detail: string;
      href: string;
    };

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getStudioDashboard(
  studio: StudioRecord,
  range: DashboardRange,
) {
  const today = todayKey();
  const { from, to } = getDashboardRangeKeys(range, today);
  const weekStart = startOfWeek(today);

  const [
    enquiries,
    bookedProjects,
    openEnquiries,
    projectCounts,
    upcoming,
    openRequests,
    openTasks,
    money,
  ] = await Promise.all([
    studioEnquiryDal.listReceivedBetween(
      studio.id,
      dateKeyToDate(from),
      dateKeyToDate(to),
    ),
    studioProjectDal.listCreatedBetween(
      studio.id,
      dateKeyToDate(from),
      dateKeyToDate(to),
    ),
    studioEnquiryDal.listOpen(studio.id),
    studioProjectDal.countByStatus(studio.id),
    getScheduledEvents(studio.id, weekStart, addDays(today, 90)),
    studioClientRequestDal.list(studio.id, { status: "open" }),
    studioTaskDal.list(studio.id, {}),
    getMoneyForRange(studio.id, from, to),
  ]);

  const pipeline = {
    new: 0,
    proposal_sent: 0,
    following_up: 0,
    booked: 0,
    lost: 0,
  } satisfies Record<EnquiryStatus, number>;
  for (const enquiry of enquiries) pipeline[enquiry.status] += 1;

  const bookedValue = bookedProjects
    .filter((project) => project.status !== "archived")
    .reduce((sum, project) => sum + (project.totalValue ?? 0), 0);

  const futureEvents = upcoming.filter((event) => event.dateKey >= today);
  const weekEnd = addDays(weekStart, 7);

  const actions: DashboardAction[] = [];
  const now = Date.now();

  // Client requests waiting longest come first: they cost the most goodwill.
  for (const request of openRequests.slice(0, 3)) {
    const ageDays = Math.floor((now - request.createdAt.getTime()) / DAY_MS);
    actions.push({
      kind: "request",
      id: `request-${request.id}`,
      title: `Client request: “${request.message.slice(0, 60)}${request.message.length > 60 ? "…" : ""}”`,
      detail:
        ageDays === 0
          ? "Came in today"
          : `Waiting ${ageDays} day${ageDays === 1 ? "" : "s"}`,
      href: "/studio/requests",
    });
  }

  const overdueTasks = openTasks.filter(
    (task) =>
      task.status !== "done" && task.dueDate && dateToKey(task.dueDate) < today,
  );
  if (overdueTasks.length > 0) {
    actions.push({
      kind: "task",
      id: "tasks-overdue",
      title: `${overdueTasks.length} deliverable${overdueTasks.length === 1 ? "" : "s"} overdue`,
      detail: overdueTasks
        .slice(0, 2)
        .map((task) => task.title)
        .join(", "),
      href: "/studio/post-production?view=overdue",
    });
  }

  for (const enquiry of openEnquiries) {
    const ageDays = Math.floor((now - enquiry.createdAt.getTime()) / DAY_MS);
    const pending = nextFollowUp(enquiry.followUps);
    const pendingKey = pending ? dateToKey(pending.dueAt) : null;

    if (pending && pendingKey && pendingKey <= today) {
      actions.push({
        kind: "follow_up",
        id: `follow-${enquiry.id}`,
        title: `Follow up with ${enquiry.name}`,
        detail:
          pendingKey === today
            ? `${followUpModeLabels[pending.mode]} due today${pending.note ? ` · ${pending.note}` : ""}`
            : `Overdue since ${formatDay(pendingKey, "short")}`,
        href: "/studio/follow-ups",
      });
    } else if (pending) {
      // A follow-up is already planned; nothing to nag about yet.
    } else if (enquiry.status === "new" && ageDays >= 1) {
      actions.push({
        kind: "reply",
        id: `reply-${enquiry.id}`,
        title: `Reply to ${enquiry.name}`,
        detail: `New enquiry waiting ${ageDays} day${ageDays === 1 ? "" : "s"}`,
        href: `/studio/enquiries?q=${encodeURIComponent(enquiry.name)}`,
      });
    } else if (
      enquiry.status !== "new" &&
      enquiry.eventDate &&
      dateToKey(enquiry.eventDate) <= addDays(today, 30) &&
      dateToKey(enquiry.eventDate) >= today
    ) {
      actions.push({
        kind: "follow_up",
        id: `follow-${enquiry.id}`,
        title: `Follow up with ${enquiry.name}`,
        detail: "Their date is under 30 days away and still not booked",
        href: `/studio/enquiries?q=${encodeURIComponent(enquiry.name)}`,
      });
    }
  }

  for (const event of futureEvents) {
    if (event.openSlots > 0 && event.dateKey <= addDays(today, 60)) {
      actions.push({
        kind: "crew",
        id: `crew-${event.id}`,
        title: `${event.openSlots} crew slot${event.openSlots === 1 ? "" : "s"} open · ${event.projectName}`,
        detail: `${event.name} · ${formatDay(event.dateKey, "weekday")}`,
        href: `/studio/projects/${event.projectId}`,
      });
    }
  }

  // Shoots in the next 3 weeks whose contract still isn't signed.
  const soonByProject = new Map<string, string>();
  for (const event of futureEvents) {
    if (event.dateKey > addDays(today, 21)) continue;
    const seen = soonByProject.get(event.projectId);
    if (!seen || event.dateKey < seen) {
      soonByProject.set(event.projectId, event.dateKey);
    }
  }
  if (soonByProject.size > 0) {
    const unsigned = await collections.studioProject
      .find(
        {
          _id: { $in: [...soonByProject.keys()] },
          studioId: studio.id,
          contractVisible: { $ne: false },
          contractStatus: { $ne: "accepted" },
        },
        { projection: { name: 1, contractStatus: 1 } },
      )
      .toArray();
    for (const project of unsigned) {
      const day = soonByProject.get(project._id) ?? today;
      actions.push({
        kind: "contract",
        id: `contract-${project._id}`,
        title: `Contract not signed · ${project.name}`,
        detail: `${
          project.contractStatus === "pending"
            ? "Not sent yet"
            : project.contractStatus === "viewed"
              ? "Opened, not signed"
              : "Sent, not opened"
        } · shoot ${formatDay(day, "short")}`,
        href: `/studio/projects/${project._id}?tab=contract`,
      });
    }
  }

  return {
    range: { from, to },
    today,
    money,
    totals: {
      enquiries: enquiries.length,
      bookedValue,
      bookings: bookedProjects.length,
      activeProjects: projectCounts.active ?? 0,
      upcomingShoots: futureEvents.filter(
        (event) => event.dateKey < addDays(today, 30),
      ).length,
    },
    pipeline,
    conversion: enquiries.length
      ? Math.round((pipeline.booked / enquiries.length) * 100)
      : 0,
    actions: actions.slice(0, 6),
    actionCount: actions.length,
    week: {
      start: weekStart,
      events: upcoming.filter(
        (event) => event.dateKey >= weekStart && event.dateKey < weekEnd,
      ),
    },
    nextShoots: futureEvents.slice(0, 5),
  };
}
