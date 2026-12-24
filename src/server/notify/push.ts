import "server-only";

import { env } from "@/lib/env";
import { collections } from "@/server/db";
import type { DevicePlatform } from "@/server/db/schema";
import { gcpAccessToken, gcpServiceAccount } from "@/server/gcp/access-token";

/**
 * Push notifications through Firebase Cloud Messaging (HTTP v1 API).
 *
 * Every in-app notification is also pushed to the user's registered devices
 * (Android app, browsers). Sending never throws: a failed push must not fail
 * the action that created the notification. Off until FIREBASE_PUSH_ENABLED.
 */

export type PushMessage = {
  title: string;
  body: string | null;
  /** Web path the notification opens (the app maps it to a screen). */
  link: string | null;
  type: string;
  notificationId: string;
};

/** Swappable so tests can capture sends without calling Google. */
export const pushTransport = {
  async send(
    token: string,
    message: PushMessage,
    platform: DevicePlatform,
  ): Promise<"ok" | "gone" | "error"> {
    const projectId =
      env.FIREBASE_PROJECT_ID ??
      env.GCP_PROJECT_ID ??
      gcpServiceAccount()?.project_id;
    if (!projectId) return "error";
    const accessToken = await gcpAccessToken(FCM_SCOPE);
    const data = {
      type: message.type,
      link: message.link ?? "",
      notificationId: message.notificationId,
    };
    const notification = {
      title: message.title,
      ...(message.body ? { body: message.body } : {}),
    };
    const response = await fetch(
      `https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          message: {
            token,
            notification,
            data,
            ...(platform === "android"
              ? {
                  android: {
                    priority: "HIGH",
                    notification: {
                      channel_id: "p4u_updates",
                      tag: message.notificationId,
                    },
                  },
                }
              : {}),
            ...(platform === "web" && message.link
              ? {
                  webpush: {
                    fcm_options: {
                      link: absoluteLink(message.link),
                    },
                  },
                }
              : {}),
          },
        }),
      },
    );
    if (response.ok) return "ok";
    const text = await response.text().catch(() => "");
    // UNREGISTERED / INVALID_ARGUMENT on the token: the install is gone.
    if (
      response.status === 404 ||
      (response.status === 400 && /registration token|UNREGISTERED/i.test(text))
    ) {
      return "gone";
    }
    console.error(
      "[push] FCM send failed",
      response.status,
      text.slice(0, 300),
    );
    return "error";
  },
};

function absoluteLink(link: string) {
  if (/^https?:\/\//.test(link)) return link;
  return `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}${link}`;
}

const FCM_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";

export function isPushEnabled() {
  return env.FIREBASE_PUSH_ENABLED;
}

/** Pushes to every device of the user; drops tokens FCM says are gone. */
export async function pushToUser(userId: string, message: PushMessage) {
  if (!isPushEnabled()) return { sent: 0 };
  try {
    const devices = await collections.userDevice
      .find({ userId }, { projection: { token: 1, platform: 1 } })
      .toArray();
    let sent = 0;
    const gone: string[] = [];
    await Promise.all(
      devices.map(async (device) => {
        try {
          const result = await pushTransport.send(
            device.token,
            message,
            device.platform,
          );
          if (result === "ok") sent++;
          if (result === "gone") gone.push(device.token);
        } catch (error) {
          console.error("[push] send error", error);
        }
      }),
    );
    if (gone.length) {
      await collections.userDevice.deleteMany({ token: { $in: gone } });
    }
    return { sent };
  } catch (error) {
    console.error("[push] failed", error);
    return { sent: 0 };
  }
}

/** Fire-and-forget wrapper for callers that must not wait on Google. */
export function queuePush(userId: string, message: PushMessage) {
  if (!isPushEnabled()) return;
  void pushToUser(userId, message);
}
