/**
 * Site analytics consent and cookies, shared by the browser tracker, the
 * cookie banner, the API and the cookie policy page.
 *
 * Analytics is on by default (opt-out). A visitor who declines gets
 * `p4u_consent=denied`: the tracker deletes its cookies, asks the server to
 * erase what it recorded for them, and from then on only sends anonymous page
 * counts (no cookie, no location, no device details).
 */

export const CONSENT_COOKIE = "p4u_consent";
export const VISITOR_COOKIE = "p4u_vid";
export const SESSION_COOKIE = "p4u_sid";

export type AnalyticsConsent = "granted" | "denied";

/** Cookie lifetimes, in seconds. Listed on the cookie policy page. */
export const CONSENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
export const VISITOR_COOKIE_MAX_AGE = 60 * 60 * 24 * 395;
/** A visit ends after 30 minutes without a page view. */
export const SESSION_COOKIE_MAX_AGE = 60 * 30;

/** How long analytics records are kept before they are deleted. */
export const ANALYTICS_RETENTION_DAYS = 730;

/** Opens the cookie banner again (footer "Cookie settings" link). */
export const OPEN_COOKIE_SETTINGS_EVENT = "p4u:open-cookie-settings";
/** Fired after the visitor changes their choice. */
export const CONSENT_CHANGED_EVENT = "p4u:consent-changed";

export function parseConsent(
  value: string | null | undefined,
): AnalyticsConsent | null {
  return value === "granted" || value === "denied" ? value : null;
}

/** Ids are random, URL-safe and short; validated the same way on the server. */
export const ANALYTICS_ID_PATTERN = /^[A-Za-z0-9_-]{16,40}$/;
