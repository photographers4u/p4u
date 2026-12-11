import posthog from "posthog-js";
import { CONSENT_COOKIE, parseConsent } from "@/lib/analytics/consent";

/**
 * PostHog follows the same rule as the site's own analytics: on by default,
 * off once the visitor declines in the cookie banner.
 */

/** The cookie banner's choice; null until the visitor picks one. */
export function readAnalyticsConsent() {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
  return parseConsent(match?.slice(CONSENT_COOKIE.length + 1));
}

/** Brings PostHog's opt-in state in line with the cookie banner. */
export function applyPostHogConsent() {
  if (readAnalyticsConsent() === "denied") {
    if (!posthog.has_opted_out_capturing()) {
      // reset() also clears PostHog's consent state, so it must come first.
      posthog.reset();
      posthog.opt_out_capturing();
    }
  } else if (posthog.has_opted_out_capturing()) {
    posthog.opt_in_capturing();
  }
}

/**
 * Use instead of `posthog.reset()`: resetting clears the stored consent, so
 * the visitor's choice is applied again straight after.
 */
export function resetPostHog() {
  posthog.reset();
  if (readAnalyticsConsent() === "denied") {
    posthog.opt_out_capturing();
  } else {
    posthog.opt_in_capturing();
  }
}
