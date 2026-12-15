import "server-only";

import { isAdminPanelRole } from "@/lib/admin-role";
import { collections } from "@/server/db";

/**
 * Why a user can't delete their own account, or null if they can.
 *
 * Self-service deletion is for client accounts only. Deleting a staff,
 * photographer or studio account would also wipe a public profile or a
 * studio's business records, so those go through support instead.
 */
export async function getAccountDeletionBlocker(user: {
  id: string;
  role?: string | null;
}): Promise<string | null> {
  if (isAdminPanelRole(user.role)) {
    return "Staff accounts can't be deleted here. Ask an admin to remove your access.";
  }

  const [photographer, studio, membership] = await Promise.all([
    collections.photographer.findOne(
      { userId: user.id },
      { projection: { _id: 1 } },
    ),
    collections.studio.findOne(
      { ownerId: user.id },
      { projection: { _id: 1 } },
    ),
    collections.studioMember.findOne(
      { p4uUserId: user.id },
      { projection: { _id: 1 } },
    ),
  ]);

  if (photographer || studio || membership) {
    return "This account has a photographer profile or studio. Contact support to delete it.";
  }

  return null;
}
