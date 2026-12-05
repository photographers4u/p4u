import "server-only";

import { collections } from "@/server/db";
import { createNotification } from "@/server/services/notification";
import type { CreateNotificationInput } from "@/zod/schema/notification";

/**
 * In-app ping to the studio owner about something a client did. Never fails
 * the client's action.
 */
export async function notifyStudioOwner(
  studioId: string,
  input: Omit<CreateNotificationInput, "userId">,
) {
  try {
    const studio = await collections.studio.findOne(
      { _id: studioId },
      { projection: { ownerId: 1 } },
    );
    if (studio) await createNotification({ ...input, userId: studio.ownerId });
  } catch (error) {
    console.error("[studio] client-action notification failed", error);
  }
}
