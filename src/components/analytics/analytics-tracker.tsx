"use client";

import { usePathname } from "next/navigation";
import { useReportWebVitals } from "next/web-vitals";
import { useEffect } from "react";
import {
  handlePageHide,
  handleVisibilityChange,
  reportVital,
  trackPageview,
} from "@/lib/analytics/client";

/**
 * Records a page view on every route change, how long each page stays
 * visible, and the Core Web Vitals of the page load. Mounted once in the root
 * layout; renders nothing.
 */
export function AnalyticsTracker() {
  const pathname = usePathname();

  useReportWebVitals((metric) => reportVital(metric.name, metric.value));

  useEffect(() => {
    if (pathname) void trackPageview(pathname);
  }, [pathname]);

  useEffect(() => {
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("pagehide", handlePageHide);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("pagehide", handlePageHide);
    };
  }, []);

  return null;
}
