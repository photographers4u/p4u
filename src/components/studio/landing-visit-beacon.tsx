"use client";

import { useEffect } from "react";
import { apiClient } from "@/lib/api-client";

/** Counts one visit per browser session, link and tracking tag. */
export function LandingVisitBeacon({
  slug,
  src,
  campaign,
}: {
  slug: string;
  src: string | null;
  campaign: string | null;
}) {
  useEffect(() => {
    const key = `p4u-visit:${slug}:${src ?? ""}:${campaign ?? ""}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // Private mode: count anyway.
    }
    void apiClient["studio-public"].book[":slug"].visit.$post({
      param: { slug },
      json: { src, campaign },
    });
  }, [slug, src, campaign]);

  return null;
}
