"use client";

import {
  type AnalyticsConsent,
  CONSENT_CHANGED_EVENT,
  CONSENT_COOKIE,
  CONSENT_COOKIE_MAX_AGE,
  parseConsent,
  SESSION_COOKIE,
  SESSION_COOKIE_MAX_AGE,
  VISITOR_COOKIE,
  VISITOR_COOKIE_MAX_AGE,
} from "@/lib/analytics/consent";
import type {
  SiteAnalyticsClientInfo,
  SiteAnalyticsCollectInput,
  SiteAnalyticsContact,
  SiteAnalyticsSearch,
  SiteAnalyticsUtm,
} from "@/zod/schema/site-analytics";

const COLLECT_URL = "/api/site-analytics/collect";
const LOCATION_URL = "/api/site-analytics/location";
const FORGET_URL = "/api/site-analytics/forget";

/** Pages that are never tracked. */
const EXCLUDED_PATHS = [/^\/admin(\/|$)/, /^\/api(\/|$)/];

// ---------------------------------------------------------------------------
// Cookies
// ---------------------------------------------------------------------------

function readCookie(name: string) {
  const match = document.cookie
    .split("; ")
    .find((entry) => entry.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : null;
}

function writeCookie(name: string, value: string, maxAge: number) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  // biome-ignore lint/suspicious/noDocumentCookie: plain first-party cookies; the Cookie Store API isn't in Safari
  document.cookie = `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
}

function deleteCookie(name: string) {
  // biome-ignore lint/suspicious/noDocumentCookie: see writeCookie
  document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
}

export function getConsent(): AnalyticsConsent | null {
  return parseConsent(readCookie(CONSENT_COOKIE));
}

function newAnalyticsId() {
  return crypto.randomUUID().replaceAll("-", "");
}

/**
 * Saves the visitor's choice. Declining removes the analytics cookies and
 * erases what was recorded for this browser.
 */
export async function setConsent(consent: AnalyticsConsent) {
  writeCookie(CONSENT_COOKIE, consent, CONSENT_COOKIE_MAX_AGE);

  if (consent === "denied") {
    const visitorId = readCookie(VISITOR_COOKIE);
    deleteCookie(VISITOR_COOKIE);
    deleteCookie(SESSION_COOKIE);
    current = null;
    landing = null;
    if (visitorId) {
      await fetch(FORGET_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId }),
        keepalive: true,
      }).catch(() => undefined);
    }
  }

  window.dispatchEvent(new CustomEvent(CONSENT_CHANGED_EVENT));
}

// ---------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------

function send(
  payload: SiteAnalyticsCollectInput,
  { beacon = false } = {},
): Promise<unknown> {
  const body = JSON.stringify(payload);
  if (beacon && navigator.sendBeacon) {
    navigator.sendBeacon(
      COLLECT_URL,
      new Blob([body], { type: "application/json" }),
    );
    return Promise.resolve();
  }
  return fetch(COLLECT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
    keepalive: true,
    credentials: "same-origin",
  }).catch(() => undefined);
}

type UADataLike = {
  getHighEntropyValues?: (hints: string[]) => Promise<{
    model?: string;
    platform?: string;
    platformVersion?: string;
    mobile?: boolean;
  }>;
};

let clientInfoPromise: Promise<SiteAnalyticsClientInfo> | null = null;

function getClientInfo() {
  if (!clientInfoPromise) {
    clientInfoPromise = (async () => {
      const uaData = (navigator as Navigator & { userAgentData?: UADataLike })
        .userAgentData;
      let hints: SiteAnalyticsClientInfo["hints"] = null;
      try {
        const values = await uaData?.getHighEntropyValues?.([
          "model",
          "platform",
          "platformVersion",
        ]);
        if (values) {
          hints = {
            model: values.model?.slice(0, 80) || null,
            platform: values.platform?.slice(0, 40) || null,
            platformVersion: values.platformVersion?.slice(0, 40) || null,
            mobile: typeof values.mobile === "boolean" ? values.mobile : null,
          };
        }
      } catch {
        hints = null;
      }

      let timezone: string | null = null;
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
      } catch {
        timezone = null;
      }

      const connection = (
        navigator as Navigator & {
          connection?: { effectiveType?: string; saveData?: boolean };
        }
      ).connection;

      return {
        connection: connection?.effectiveType?.slice(0, 20) ?? null,
        saveData:
          typeof connection?.saveData === "boolean"
            ? connection.saveData
            : null,
        screenWidth: Math.round(window.screen.width) || 0,
        screenHeight: Math.round(window.screen.height) || 0,
        pixelRatio: Math.round((window.devicePixelRatio || 1) * 100) / 100,
        maxTouchPoints: navigator.maxTouchPoints || 0,
        language: navigator.language?.slice(0, 35) || null,
        timezone: timezone?.slice(0, 64) ?? null,
        hints,
      };
    })();
  }
  return clientInfoPromise;
}

function readUtm(): SiteAnalyticsUtm | null {
  const params = new URLSearchParams(window.location.search);
  const utm = {
    source: params.get("utm_source")?.slice(0, 100) || null,
    medium: params.get("utm_medium")?.slice(0, 100) || null,
    campaign: params.get("utm_campaign")?.slice(0, 150) || null,
  };
  return utm.source || utm.medium || utm.campaign ? utm : null;
}

function externalReferrer() {
  const referrer = document.referrer;
  if (!referrer) return null;
  try {
    return new URL(referrer).host === window.location.host
      ? null
      : referrer.slice(0, 500);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Page views and engaged time
// ---------------------------------------------------------------------------

type CurrentPage = {
  sessionId: string;
  pageviewId: string;
  path: string;
  startedAt: number;
  engagedMs: number;
  visibleSince: number | null;
};

let current: CurrentPage | null = null;
/**
 * The first page view of this page load. Core Web Vitals describe the
 * full page load, so they are stored on it even after client-side
 * navigation to other pages.
 */
let landing: { sessionId: string; pageviewId: string } | null = null;
/** Settles once the landing page view has reached the server. */
let landingSaved: Promise<unknown> = Promise.resolve();
/**
 * Settles once the latest page view has been sent. Page components (search,
 * contact buttons) can report before the root tracker has recorded the page
 * and created the visit, so their events wait for it.
 */
let resolveFirstPageview: ((value: unknown) => void) | null = null;
let pageviewSaved: Promise<unknown> = new Promise((resolve) => {
  resolveFirstPageview = resolve;
});

function afterPageview(callback: () => void) {
  void pageviewSaved.then(callback);
}

/** Lets queued events go (they drop themselves if there is no visit). */
function releaseQueuedEvents() {
  resolveFirstPageview?.(undefined);
  resolveFirstPageview = null;
}
let pingTimer: ReturnType<typeof setInterval> | null = null;
const PING_INTERVAL_MS = 60 * 1000;

function ids() {
  if (getConsent() === "denied") return null;
  const visitorId = readCookie(VISITOR_COOKIE);
  const sessionId = readCookie(SESSION_COOKIE);
  return visitorId && sessionId ? { visitorId, sessionId } : null;
}

/** Keeps the visit "live" while the tab is visible. */
function startPings() {
  if (pingTimer) return;
  pingTimer = setInterval(() => {
    if (document.visibilityState !== "visible") return;
    const visit = ids();
    if (!visit) return;
    // Refresh the 30-minute visit window while someone is reading.
    writeCookie(SESSION_COOKIE, visit.sessionId, SESSION_COOKIE_MAX_AGE);
    send({ kind: "ping", ...visit });
  }, PING_INTERVAL_MS);
}

/** A search or filter change on the photographer list. */
export function trackSearch(search: SiteAnalyticsSearch) {
  const path = window.location.pathname.slice(0, 300);
  afterPageview(() => {
    const visit = ids();
    if (!visit) return;
    send({ kind: "search", ...visit, path, search });
  });
}

/** A photographer profile opened by a real person (once per page view). */
export function trackProfileView(photographerId: string) {
  const path = window.location.pathname.slice(0, 300);
  afterPageview(() => {
    const visit = ids();
    if (!visit) return;
    send({ kind: "profile_view", ...visit, path, photographerId });
  });
}

/** A Call or Email tap on a photographer profile. */
export function trackContactClick(contact: SiteAnalyticsContact) {
  const path = window.location.pathname.slice(0, 300);
  afterPageview(() => {
    const visit = ids();
    if (!visit) return;
    send(
      { kind: "contact_click", ...visit, path, contact },
      // The tap usually navigates away (tel:, mailto: or the sign-in page).
      { beacon: true },
    );
  });
}

type VitalName = "LCP" | "INP" | "CLS" | "FCP" | "TTFB";

/** One Core Web Vital for this page load (from next/web-vitals). */
export function reportVital(name: string, value: number) {
  if (!landing || getConsent() === "denied") return;
  const key = (
    { LCP: "lcp", INP: "inp", CLS: "cls", FCP: "fcp", TTFB: "ttfb" } as const
  )[name as VitalName];
  if (!key || !Number.isFinite(value) || value < 0) return;
  const target = landing;
  // TTFB and FCP can arrive before the page view itself is stored.
  void landingSaved.then(() =>
    send(
      {
        kind: "vitals",
        ...target,
        [key]:
          key === "cls" ? Math.round(value * 1000) / 1000 : Math.round(value),
      },
      // CLS and INP are reported when the tab is hidden or closed.
      { beacon: true },
    ),
  );
}

function engagedSoFar(page: CurrentPage) {
  return (
    page.engagedMs +
    (page.visibleSince === null ? 0 : Date.now() - page.visibleSince)
  );
}

/** Reports how long the current page has been visible (cumulative). */
function flushEngagement({ beacon }: { beacon: boolean }) {
  if (!current) return;
  send(
    {
      kind: "leave",
      sessionId: current.sessionId,
      pageviewId: current.pageviewId,
      engagedMs: Math.min(engagedSoFar(current), 24 * 60 * 60 * 1000),
    },
    { beacon },
  );
}

export function handleVisibilityChange() {
  if (!current) return;
  if (document.visibilityState === "hidden") {
    current.engagedMs = engagedSoFar(current);
    current.visibleSince = null;
    flushEngagement({ beacon: true });
  } else if (current.visibleSince === null) {
    current.visibleSince = Date.now();
  }
}

export function handlePageHide() {
  if (!current) return;
  flushEngagement({ beacon: true });
}

export async function trackPageview(path: string) {
  if (EXCLUDED_PATHS.some((pattern) => pattern.test(path))) {
    flushEngagement({ beacon: false });
    current = null;
    releaseQueuedEvents();
    return;
  }

  // React re-runs effects in development; one view per page per second.
  if (current?.path === path && Date.now() - current.startedAt < 1000) return;

  flushEngagement({ beacon: false });

  if (getConsent() === "denied") {
    current = null;
    releaseQueuedEvents();
    send({ kind: "anonymous", path: path.slice(0, 300) });
    return;
  }

  const existingVisitor = readCookie(VISITOR_COOKIE);
  const visitorId = existingVisitor ?? newAnalyticsId();
  const existingSession = readCookie(SESSION_COOKIE);
  const sessionId = existingSession ?? newAnalyticsId();
  writeCookie(VISITOR_COOKIE, visitorId, VISITOR_COOKIE_MAX_AGE);
  writeCookie(SESSION_COOKIE, sessionId, SESSION_COOKIE_MAX_AGE);

  const pageviewId = newAnalyticsId();
  const isLanding = !landing;
  if (isLanding) landing = { sessionId, pageviewId };
  startPings();
  current = {
    sessionId,
    pageviewId,
    path,
    startedAt: Date.now(),
    engagedMs: 0,
    visibleSince: document.visibilityState === "visible" ? Date.now() : null,
  };

  const referrer = existingSession ? null : externalReferrer();
  const utm = existingSession ? null : readUtm();
  // Assigned before any await so vitals reported meanwhile wait for it.
  const saved = getClientInfo().then((client) =>
    send({
      kind: "pageview",
      visitorId,
      sessionId,
      pageviewId,
      path: path.slice(0, 300),
      referrer,
      utm,
      client,
      isNewVisitor: !existingVisitor,
    }),
  );
  if (isLanding) landingSaved = saved;
  pageviewSaved = saved;
  await saved;
  releaseQueuedEvents();
}

// ---------------------------------------------------------------------------
// Precise location (opt-in, browser permission)
// ---------------------------------------------------------------------------

export type LocatedPlace = {
  locality: string | null;
  city: string | null;
  region: string | null;
};

export class LocationUnavailableError extends Error {
  constructor(public reason: "unsupported" | "denied" | "failed") {
    super(reason);
  }
}

/**
 * Asks the browser for the visitor's position and returns the locality. The
 * server stores it on the visit (rounded to ~1 km) unless the visitor
 * declined analytics, in which case it is only looked up.
 */
export async function locateVisitor(): Promise<LocatedPlace> {
  if (!("geolocation" in navigator)) {
    throw new LocationUnavailableError("unsupported");
  }

  const position = await new Promise<GeolocationPosition>((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: 15000,
      maximumAge: 10 * 60 * 1000,
    }),
  ).catch((error: GeolocationPositionError) => {
    throw new LocationUnavailableError(
      error.code === error.PERMISSION_DENIED ? "denied" : "failed",
    );
  });

  const tracking = getConsent() !== "denied";
  const response = await fetch(LOCATION_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyMeters: Number.isFinite(position.coords.accuracy)
        ? position.coords.accuracy
        : null,
      visitorId: tracking ? readCookie(VISITOR_COOKIE) : null,
      sessionId: tracking ? readCookie(SESSION_COOKIE) : null,
    }),
  }).catch(() => null);

  if (!response?.ok) throw new LocationUnavailableError("failed");
  return (await response.json()) as LocatedPlace;
}
