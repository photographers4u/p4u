import "server-only";

import type { WhatsAppTemplateKey } from "@/config/whatsapp-templates";
import { collections } from "@/server/db";
import {
  type StudioEmail,
  sendStudioUpdate,
} from "@/server/email/senders/studio";
import { createNotification } from "@/server/services/notification";
import { sendWhatsAppTemplate } from "@/server/whatsapp/send-template";
import type { CreateNotificationInput } from "@/zod/schema/notification";

export type WhatsAppMessage = {
  template: WhatsAppTemplateKey;
  variables: string[];
};

type Channels = {
  whatsapp?: WhatsAppMessage | null;
  email?: StudioEmail | null;
};

/**
 * Tells a studio owner about something a client did: always in-app, plus
 * WhatsApp and email unless the studio turned them off (Settings ->
 * Workspace). Every channel is best-effort; this never throws, so the
 * client's action is never lost because a notification failed.
 */
export async function notifyStudioOwner(
  studioId: string,
  inApp: Omit<CreateNotificationInput, "userId">,
  channels: Channels = {},
) {
  try {
    const studio = await collections.studio.findOne(
      { _id: studioId },
      { projection: { ownerId: 1, phone: 1, notifyOn: 1 } },
    );
    if (!studio) return;

    const owner = await collections.user.findOne(
      { _id: studio.ownerId },
      { projection: { email: 1, phoneNumber: 1 } },
    );
    const wantsWhatsApp = studio.notifyOn?.whatsapp !== false;
    const wantsEmail = studio.notifyOn?.email !== false;

    await Promise.allSettled([
      createNotification({ ...inApp, userId: studio.ownerId }),
      channels.whatsapp && wantsWhatsApp
        ? sendWhatsAppTemplate(
            owner?.phoneNumber ?? studio.phone,
            channels.whatsapp.template,
            channels.whatsapp.variables,
          )
        : null,
      channels.email && wantsEmail && owner?.email
        ? sendStudioUpdate(owner.email, channels.email)
        : null,
    ]).then((results) => {
      for (const result of results) {
        if (result.status === "rejected") {
          console.error("[studio] notification channel failed", result.reason);
        }
      }
    });
  } catch (error) {
    console.error("[studio] client-action notification failed", error);
  }
}

/**
 * Sends a studio's client a WhatsApp and/or email (quote links, gallery
 * ready…). Best-effort, never throws.
 */
export async function notifyClient(
  to: { phone: string | null; email: string | null },
  channels: Channels,
) {
  const results = await Promise.allSettled([
    channels.whatsapp
      ? sendWhatsAppTemplate(
          to.phone,
          channels.whatsapp.template,
          channels.whatsapp.variables,
        )
      : null,
    channels.email && to.email
      ? sendStudioUpdate(to.email, channels.email)
      : null,
  ]);
  for (const result of results) {
    if (result.status === "rejected") {
      console.error("[studio] client notification failed", result.reason);
    }
  }
}
