import "server-only";

import { getContactEmail } from "@/lib/phone";
import { memberRoleLabels } from "@/lib/studio";
import { collections } from "@/server/db";
import { newId } from "@/server/db/helpers/base-column";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { escapeRegex, isDuplicateKeyError } from "@/server/db/helpers/mongo";
import type { StudioMemberDoc } from "@/server/db/schema";
import { createNotification } from "@/server/services/notification";
import { requireStudio } from "@/server/services/studio";
import type { photographerWorkflowStatusValues } from "@/zod/schema/photographer";
import type { MemberRole, MemberType } from "@/zod/schema/studio";

/** Public profile link for a photographer. */
export function photographerProfilePath(slug: string | null) {
  return slug ? `/p/${slug}` : null;
}

async function notifySafely(input: Parameters<typeof createNotification>[0]) {
  try {
    await createNotification(input);
  } catch (error) {
    console.error("Failed to send team invite notification", { error });
  }
}

/** Live profiles: approved, or published while verification is pending. */
const INVITABLE_STATUSES: (typeof photographerWorkflowStatusValues)[number][] =
  ["approved", "pending_verification"];
const REINVITE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Studio side
// ---------------------------------------------------------------------------

/**
 * Published Photographers4U photographers matching `q`, with only what their
 * public profile already shows. Contact details are never returned here.
 */
export async function searchP4uPhotographers(userId: string, q: string) {
  const studio = await requireStudio(userId, "team.manage");
  const pattern = { $regex: escapeRegex(q.trim()), $options: "i" };

  const [rows, existing] = await Promise.all([
    collections.photographer
      .find(
        {
          isPublished: true,
          status: { $in: INVITABLE_STATUSES },
          userId: { $ne: userId },
          $or: [{ name: pattern }, { locationCity: pattern }],
        },
        {
          projection: {
            name: 1,
            avatar: 1,
            slug: 1,
            locationCity: 1,
            experienceYears: 1,
            userId: 1,
          },
        },
      )
      .limit(12)
      .toArray(),
    collections.studioMember
      .find(
        { studioId: studio.id, p4uUserId: { $type: "string" } },
        { projection: { p4uUserId: 1, inviteStatus: 1 } },
      )
      .toArray(),
  ]);

  const statusByUser = new Map(
    existing.map((member) => [member.p4uUserId, member.inviteStatus]),
  );

  return rows.map((row) => ({
    id: row._id,
    name: row.name ?? "Photographer",
    avatar: row.avatar,
    city: row.locationCity,
    experienceYears: row.experienceYears,
    profilePath: photographerProfilePath(row.slug),
    /** Already on this studio's team (or invited). */
    status: statusByUser.get(row.userId) ?? null,
  }));
}

export async function inviteP4uPhotographer(
  userId: string,
  input: { photographerId: string; role: MemberRole; type: MemberType },
) {
  const studio = await requireStudio(userId, "team.manage");
  const photographer = await collections.photographer.findOne(
    {
      _id: input.photographerId,
      isPublished: true,
      status: { $in: INVITABLE_STATUSES },
    },
    { projection: { name: 1, userId: 1 } },
  );

  if (!photographer) {
    throw new NotFoundError("That photographer isn't available to invite.");
  }
  if (photographer.userId === userId) {
    throw new BadRequestError("You're already on your own team.");
  }

  const existing = await collections.studioMember.findOne({
    studioId: studio.id,
    p4uUserId: photographer.userId,
  });

  const now = new Date();
  const name = photographer.name ?? "Photographer";

  if (existing) {
    if (existing.inviteStatus !== "declined") {
      throw new ConflictError(
        existing.inviteStatus === "accepted"
          ? `${name} is already on your team.`
          : `${name} already has a pending invite.`,
      );
    }
    // Declined (or left) recently: don't let a studio keep pinging them.
    const since = existing.respondedAt?.getTime() ?? 0;
    if (Date.now() - since < REINVITE_COOLDOWN_MS) {
      throw new ConflictError(
        `${name} declined recently. You can invite them again in a few days.`,
      );
    }
    // Declined before: send a fresh invite on the same entry.
    await collections.studioMember.updateOne(
      { _id: existing._id, studioId: studio.id },
      {
        $set: {
          role: input.role,
          type: input.type,
          inviteStatus: "invited",
          invitedAt: now,
          respondedAt: null,
          updatedAt: now,
        },
      },
    );
  } else {
    const doc: StudioMemberDoc = {
      _id: newId(),
      studioId: studio.id,
      name,
      role: input.role,
      type: input.type,
      phone: null,
      email: null,
      dayRate: null,
      isOwner: false,
      p4uPhotographerId: photographer._id,
      p4uUserId: photographer.userId,
      inviteStatus: "invited",
      invitedAt: now,
      respondedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    try {
      await collections.studioMember.insertOne(doc);
    } catch (error) {
      if (isDuplicateKeyError(error)) {
        throw new ConflictError(`${name} already has a pending invite.`);
      }
      throw error;
    }
  }

  await notifySafely({
    userId: photographer.userId,
    type: "team_invite",
    title: `${studio.name} invited you to their team`,
    body: `As ${memberRoleLabels[input.role].toLowerCase()}. Accept to share your contact details with them.`,
    link: "/invites",
  });
}

// ---------------------------------------------------------------------------
// Invitee side
// ---------------------------------------------------------------------------

export async function listMyInvites(userId: string) {
  const members = await collections.studioMember
    .find({ p4uUserId: userId, inviteStatus: { $in: ["invited", "accepted"] } })
    .sort({ invitedAt: -1 })
    .toArray();

  if (members.length === 0) return { pending: [], teams: [] };

  const studios = await collections.studio
    .find(
      { _id: { $in: [...new Set(members.map((m) => m.studioId))] } },
      { projection: { name: 1, city: 1, ownerId: 1 } },
    )
    .toArray();
  const owners = await collections.user
    .find(
      { _id: { $in: studios.map((s) => s.ownerId) } },
      { projection: { name: 1 } },
    )
    .toArray();
  const studioById = new Map(studios.map((s) => [s._id, s]));
  const ownerName = new Map(owners.map((u) => [u._id, u.name]));

  const rows = members.flatMap((member) => {
    const studio = studioById.get(member.studioId);
    if (!studio) return [];
    return [
      {
        id: member._id,
        status: member.inviteStatus ?? "invited",
        studioName: studio.name,
        studioCity: studio.city,
        ownerName: ownerName.get(studio.ownerId) ?? null,
        role: member.role,
        type: member.type,
        invitedAt: member.invitedAt ?? member.createdAt,
        respondedAt: member.respondedAt ?? null,
      },
    ];
  });

  return {
    pending: rows.filter((row) => row.status === "invited"),
    teams: rows.filter((row) => row.status === "accepted"),
  };
}

export async function countPendingInvites(userId: string) {
  return collections.studioMember.countDocuments({
    p4uUserId: userId,
    inviteStatus: "invited",
  });
}

export async function respondToInvite(
  userId: string,
  memberId: string,
  accept: boolean,
) {
  const member = await collections.studioMember.findOne({
    _id: memberId,
    p4uUserId: userId,
  });

  if (!member || member.inviteStatus !== "invited") {
    throw new NotFoundError("This invite is no longer available.");
  }

  const now = new Date();
  const set: Partial<StudioMemberDoc> = {
    inviteStatus: accept ? "accepted" : "declined",
    respondedAt: now,
    updatedAt: now,
  };

  if (accept) {
    // Share contact details only now, with the photographer's consent.
    const [user, photographer, contact] = await Promise.all([
      collections.user.findOne(
        { _id: userId },
        {
          projection: {
            name: 1,
            email: 1,
            phoneNumber: 1,
            phoneNumberVerified: 1,
          },
        },
      ),
      member.p4uPhotographerId
        ? collections.photographer.findOne(
            { _id: member.p4uPhotographerId },
            { projection: { name: 1 } },
          )
        : null,
      member.p4uPhotographerId
        ? collections.photographerContact.findOne(
            { photographerId: member.p4uPhotographerId },
            { projection: { phone: 1, email: 1 } },
          )
        : null,
    ]);

    set.name = photographer?.name ?? user?.name ?? member.name;
    set.phone =
      (user?.phoneNumberVerified ? user.phoneNumber : null) ??
      contact?.phone ??
      member.phone ??
      null;
    set.email =
      getContactEmail(user?.email) || contact?.email || member.email || null;
  }

  const result = await collections.studioMember.updateOne(
    { _id: memberId, p4uUserId: userId, inviteStatus: "invited" },
    { $set: set },
  );
  if (result.matchedCount === 0) {
    throw new NotFoundError("This invite is no longer available.");
  }

  const studio = await collections.studio.findOne(
    { _id: member.studioId },
    { projection: { ownerId: 1 } },
  );
  if (studio) {
    await notifySafely({
      userId: studio.ownerId,
      type: accept ? "team_invite_accepted" : "team_invite_declined",
      title: accept
        ? `${set.name ?? member.name} joined your team`
        : `${member.name} declined your team invite`,
      body: accept
        ? "Their contact details are now on your Team page. You can assign them to events."
        : null,
      link: "/studio/team",
    });
  }
}

/** Lets a photographer leave a studio's team. */
export async function leaveTeam(userId: string, memberId: string) {
  const member = await collections.studioMember.findOne({
    _id: memberId,
    p4uUserId: userId,
    inviteStatus: "accepted",
  });
  if (!member) throw new NotFoundError("You're not on this team.");

  await collections.studioMember.updateOne(
    { _id: memberId },
    {
      $set: {
        inviteStatus: "declined",
        // They shared these by accepting; leaving takes them back.
        phone: null,
        email: null,
        respondedAt: new Date(),
        updatedAt: new Date(),
      },
    },
  );

  const studio = await collections.studio.findOne(
    { _id: member.studioId },
    { projection: { ownerId: 1 } },
  );
  if (studio) {
    await notifySafely({
      userId: studio.ownerId,
      type: "team_member_left",
      title: `${member.name} left your team`,
      body: "They won't be assigned to new events. Past events keep their name.",
      link: "/studio/team",
    });
  }
}

/** Profile link + photo for team members linked to Photographers4U. */
export async function getLinkedProfiles(photographerIds: string[]) {
  if (photographerIds.length === 0) return new Map<string, LinkedProfile>();
  const rows = await collections.photographer
    .find(
      { _id: { $in: photographerIds } },
      { projection: { slug: 1, avatar: 1, isPublished: 1 } },
    )
    .toArray();
  return new Map<string, LinkedProfile>(
    rows.map((row) => [
      row._id,
      {
        avatar: row.avatar,
        profilePath: row.isPublished ? photographerProfilePath(row.slug) : null,
      },
    ]),
  );
}

export type LinkedProfile = {
  avatar: string | null;
  profilePath: string | null;
};
