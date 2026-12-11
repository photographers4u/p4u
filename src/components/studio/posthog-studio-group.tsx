"use client";

import posthog from "posthog-js";
import { useEffect } from "react";
import { authClient } from "@/lib/auth-client";

/**
 * Ties the photographer's PostHog events to their studio (a PostHog group),
 * so dashboards can count and compare studios, and keeps profile status,
 * city and plan on their person. Renders nothing.
 */
export function PostHogStudioGroup({
  studioId,
  studioName,
  city,
  plan,
  planStatus,
  photographerStatus,
}: {
  studioId: string;
  studioName: string;
  city: string | null;
  /** Plan name, or "free" for studios that never subscribed. */
  plan: string;
  planStatus: string | null;
  photographerStatus: string;
}) {
  const { data, isPending } = authClient.useSession();
  const userId = data?.user.id;
  const isImpersonating = Boolean(data?.session.impersonatedBy);

  useEffect(() => {
    // An admin looking at someone's studio stays attributed to themselves.
    if (isPending || !userId || isImpersonating) return;

    posthog.group("studio", studioId, {
      name: studioName,
      city,
      plan,
      plan_status: planStatus,
    });
    posthog.setPersonProperties({
      photographer_status: photographerStatus,
      city,
      studio_plan: plan,
      studio_plan_status: planStatus,
    });
  }, [
    isPending,
    userId,
    isImpersonating,
    studioId,
    studioName,
    city,
    plan,
    planStatus,
    photographerStatus,
  ]);

  return null;
}
