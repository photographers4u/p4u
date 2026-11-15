import { collections, type DBClient } from "@/server/db";

/**
 * Keeps the studio owner's own roster entry (shown in "Assigned to" pickers,
 * crew lists, the Team page) in step with their photographer profile name.
 *
 * Only replaces names that were filled in automatically: the account name
 * (often derived from the email address at sign-up) or the previous profile
 * name. A name the owner edited by hand on the Team page is left alone.
 */
export async function syncStudioOwnerName(
  userId: string,
  name: string | null | undefined,
  previousName: string | null | undefined,
  session?: DBClient,
) {
  const nextName = name?.trim();
  if (!nextName) return;

  const [user, studio] = await Promise.all([
    collections.user.findOne(
      { _id: userId },
      { projection: { name: 1 }, session },
    ),
    collections.studio.findOne(
      { ownerId: userId },
      { projection: { _id: 1 }, session },
    ),
  ]);
  if (!studio) return;

  const replaceable = [previousName?.trim(), user?.name?.trim()].filter(
    (value): value is string => !!value && value !== nextName,
  );
  if (replaceable.length === 0) return;

  await collections.studioMember.updateOne(
    { studioId: studio._id, isOwner: true, name: { $in: replaceable } },
    { $set: { name: nextName, updatedAt: new Date() } },
    { session },
  );
}
