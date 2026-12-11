import "server-only";

import { after } from "next/server";
import { CONSENT_COOKIE } from "@/lib/analytics/consent";

/**
 * Server-side PostHog events for things the browser never sees (sign-ups,
 * first Studio open, booking page publishing, leads arriving), sent straight
 * to PostHog's capture API. Fire-and-forget: tracking never slows or breaks
 * a request. Don't put secrets, message text or client contact details in
 * properties.
 */

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();
const host = (
  process.env.NEXT_PUBLIC_POSTHOG_HOST?.trim() || "https://us.i.posthog.com"
).replace(/\/+$/, "");

type Properties = Record<string, string | number | boolean | null>;

export type StudioGroup = {
  id: string;
  name?: string | null;
  city?: string | null;
  plan?: string | null;
};

/** True when this request's visitor declined analytics in the cookie banner. */
async function visitorDeclined() {
  try {
    const { cookies } = await import("next/headers");
    return (await cookies()).get(CONSENT_COOKIE)?.value === "denied";
  } catch {
    // Outside a request (scripts, cron): nobody to ask.
    return false;
  }
}

function send(body: Record<string, unknown>) {
  const request = fetch(`${host}/i/v0/e/`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: token, ...body }),
    signal: AbortSignal.timeout(5000),
  })
    .then((response) => {
      if (!response.ok) {
        console.warn(`[posthog] capture failed: ${response.status}`);
      }
    })
    .catch((error: unknown) => {
      console.warn("[posthog] capture failed", error);
    });

  try {
    // Runs after the response is sent; keeps serverless instances alive.
    after(() => request);
  } catch {
    // Not in a request scope; the promise still runs on its own.
  }
}

/**
 * Records an event for a signed-in account. `actingUser: true` means the
 * current request is that user's own, so their cookie-banner choice applies;
 * leave it false for events about someone else (e.g. a client's enquiry
 * arriving in a photographer's studio).
 */
export async function captureServerEvent({
  userId,
  event,
  properties = {},
  studio,
  actingUser = false,
}: {
  userId: string;
  event: string;
  properties?: Properties;
  studio?: StudioGroup | null;
  actingUser?: boolean;
}) {
  if (!token) return;
  if (actingUser && (await visitorDeclined())) return;

  send({
    event,
    distinct_id: userId,
    timestamp: new Date().toISOString(),
    properties: {
      ...properties,
      $lib: "p4u-server",
      environment: process.env.NODE_ENV ?? "development",
      ...(studio ? { $groups: { studio: studio.id } } : {}),
    },
  });

  if (studio) identifyStudio(userId, studio);
}

/** Creates or updates the studio's group profile in PostHog. */
export function identifyStudio(userId: string, studio: StudioGroup) {
  if (!token) return;
  const groupSet: Properties = {};
  if (studio.name) groupSet.name = studio.name;
  if (studio.city !== undefined) groupSet.city = studio.city;
  if (studio.plan !== undefined) groupSet.plan = studio.plan ?? "free";

  send({
    event: "$groupidentify",
    distinct_id: userId,
    properties: {
      $lib: "p4u-server",
      $group_type: "studio",
      $group_key: studio.id,
      $group_set: groupSet,
    },
  });
}
