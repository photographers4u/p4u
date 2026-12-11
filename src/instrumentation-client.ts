import posthog from "posthog-js";
import { CONSENT_CHANGED_EVENT } from "@/lib/analytics/consent";
import {
  applyPostHogConsent,
  readAnalyticsConsent,
} from "@/lib/posthog-consent";

// Leave missing tokens unset and leave the client uninitialized rather than passing an empty or placeholder key.
const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN?.trim();

if (token) {
  const declined = readAnalyticsConsent() === "denied";

  posthog.init(token, {
    api_host: "/ingest",
    // The PostHog app for your region
    ui_host: process.env.NEXT_PUBLIC_POSTHOG_HOST?.includes("eu.")
      ? "https://eu.posthog.com"
      : "https://us.posthog.com",
    defaults: "2026-08-30",
    // Matches the cookie banner (see lib/posthog-consent). A visitor who
    // already declined is never tracked, not even for one page.
    opt_out_capturing_by_default: declined,
    // Nothing stored in the browser for someone who declined.
    persistence: declined ? "memory" : "localStorage+cookie",
    // Enables capturing unhandled exceptions via Error Tracking
    capture_exceptions: true,
    // Adds X-POSTHOG-DISTINCT-ID / X-POSTHOG-SESSION-ID to requests to this app's own API
    tracing_headers: [window.location.hostname],
    debug: process.env.NODE_ENV === "development",
    loaded: (instance) => {
      // Lets dashboards filter out local testing (dev uses the same project).
      instance.register({ environment: process.env.NODE_ENV });
      applyPostHogConsent();
    },
  });

  window.addEventListener(CONSENT_CHANGED_EVENT, applyPostHogConsent);
} else if (process.env.NODE_ENV === "development") {
  console.error(
    "NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN is configured",
  );
}
