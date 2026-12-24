import "server-only";

import { collections } from "@/server/db";
import {
  type StudioEmail,
  sendStudioUpdate,
} from "@/server/email/senders/studio";
import { createNotification } from "@/server/services/notification";
import type { CreateNotificationInput } from "@/zod/schema/notification";

type Channels = { email?: StudioEmail | null };

/**
 * Tells a studio owner about something a client did: always in-app, plus
 * email unless the studio turned it off (Settings -> Workspace). Every
 * channel is best-effort; this never throws, so the client's action is never
 * lost because a notification failed.
 */
export async function notifyStudioOwner(
  studioId: string,
  inApp: Omit<CreateNotificationInput, "userId">,
  channels: Channels = {},
) {
  try {
    const studio = await collections.studio.findOne(
      { _id: studioId },
      { projection: { ownerId: 1, notifyOn: 1 } },
    );
    if (!studio) return;

    const wantsEmail = channels.email && studio.notifyOn?.email !== false;
    const owner = wantsEmail
      ? await collections.user.findOne(
          { _id: studio.ownerId },
          { projection: { email: 1 } },
        )
      : null;

    const results = await Promise.allSettled([
      createNotification({ ...inApp, userId: studio.ownerId }),
      channels.email && owner?.email
        ? sendStudioUpdate(owner.email, channels.email)
        : null,
    ]);
    for (const result of results) {
      if (result.status === "rejected") {
        console.error("[studio] notification channel failed", result.reason);
      }
    }
  } catch (error) {
    console.error("[studio] client-action notification failed", error);
  }
}

/** Emails a studio's client (quote links, gallery ready…). Never throws. */
export async function notifyClient(
  email: string | null | undefined,
  channels: Channels,
) {
  if (!email || !channels.email) return;
  try {
    await sendStudioUpdate(email, channels.email);
  } catch (error) {
    console.error("[studio] client notification failed", error);
  }
}
