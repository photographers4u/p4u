"use client";

import { useEffect, useRef } from "react";
import { trackProfileView } from "@/lib/analytics/client";

/**
 * Counts a profile view from the visitor's browser: crawlers, link previews
 * and prefetches never run it, so it measures people, not page renders.
 */
export function ProfileViewBeacon({
  photographerId,
}: {
  photographerId: string;
}) {
  const sent = useRef<string | null>(null);

  useEffect(() => {
    // React re-runs effects in development; one view per mount.
    if (sent.current === photographerId) return;
    sent.current = photographerId;
    trackProfileView(photographerId);
  }, [photographerId]);

  return null;
}
