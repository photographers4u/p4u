import { ANALYTICS_RETENTION_DAYS } from "@/lib/analytics/consent";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  intField,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

const RETENTION_SECONDS = ANALYTICS_RETENTION_DAYS * 24 * 60 * 60;

export const siteDeviceTypeValues = [
  "mobile",
  "tablet",
  "desktop",
  "other",
] as const;

export const siteChannelValues = [
  "direct",
  "search",
  "social",
  "referral",
  "campaign",
  "internal",
] as const;

export type SiteDeviceType = (typeof siteDeviceTypeValues)[number];
export type SiteChannel = (typeof siteChannelValues)[number];

export type SiteDevice = {
  type: SiteDeviceType;
  /** e.g. "Apple", "Samsung". */
  vendor: string | null;
  /**
   * Best-known model. Android Chromium reports the real model ("SM-S918B");
   * Apple hides it, so iPhones are narrowed down by screen size instead
   * ("iPhone 15 / 15 Pro / 16") and `modelIsEstimate` is set.
   */
  model: string | null;
  modelIsEstimate: boolean;
  /** e.g. "iOS", "Android", "Windows", "macOS". */
  os: string | null;
  osVersion: string | null;
  browser: string | null;
  browserVersion: string | null;
  screenWidth: number | null;
  screenHeight: number | null;
  pixelRatio: number | null;
  language: string | null;
  timezone: string | null;
  /** Network quality from the Network Information API ("4g", "3g"...). */
  connection?: string | null;
  /** The visitor turned on data saver. */
  saveData?: boolean | null;
};

/** Which steps of the marketplace funnel a visit reached. */
export type SiteFunnel = {
  /** Searched or filtered the photographer list. */
  searched: boolean;
  /** Opened a photographer profile (/p/...). */
  viewedProfile: boolean;
  /** Tapped Call or Email on a profile (signed in or not). */
  contactIntent: boolean;
  /** Tapped Call or Email while signed in, so the contact was revealed. */
  contacted: boolean;
  /** Created an account during the visit. */
  signedUp: boolean;
};

/** Core Web Vitals for one page load, as the visitor experienced it. */
export type SiteVitals = {
  /** Largest Contentful Paint, ms. */
  lcp: number | null;
  /** Interaction to Next Paint, ms. */
  inp: number | null;
  /** Cumulative Layout Shift (unitless). */
  cls: number | null;
  /** First Contentful Paint, ms. */
  fcp: number | null;
  /** Time to First Byte, ms. */
  ttfb: number | null;
};

export type SiteGeo = {
  countryCode: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  /** City-level coordinates from the IP lookup, never the visitor's own. */
  latitude: number | null;
  longitude: number | null;
  /** "timezone" is a country-only guess from the browser's clock setting. */
  source: "vercel" | "cloudflare" | "dbip" | "timezone";
};

/** Shared only after the visitor allows browser location (rounded ~1 km). */
export type SiteLocality = {
  locality: string | null;
  district: string | null;
  city: string | null;
  region: string | null;
  postcode: string | null;
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  capturedAt: Date;
};

/**
 * One visit: consecutive page views by one browser with no gap longer than
 * 30 minutes. Location and device are resolved once, on the first page view.
 * The visitor's IP address is used for the lookup and never stored.
 */
export type SiteSessionDoc = {
  /** Random id from the `p4u_sid` cookie. */
  _id: string;
  /** Random id from the `p4u_vid` cookie (one per browser). */
  visitorId: string;
  /** Set when the visitor is signed in. */
  userId: string | null;
  isNewVisitor: boolean;
  startedAt: Date;
  lastSeenAt: Date;
  pageviews: number;
  /** Time pages were visible, summed over the visit. */
  engagedMs: number;
  entryPath: string;
  exitPath: string;
  referrerHost: string | null;
  channel: SiteChannel;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  device: SiteDevice;
  geo: SiteGeo | null;
  locality: SiteLocality | null;
  /** Missing on visits recorded before the funnel existed. */
  funnel?: SiteFunnel;
};

/**
 * One page view. Anonymous ones (visitor declined analytics) carry only the
 * path and time. The others repeat a few session fields so pages can be
 * broken down by city and device without a join.
 */
export type SitePageviewDoc = {
  _id: string;
  anonymous: boolean;
  sessionId: string | null;
  visitorId: string | null;
  path: string;
  createdAt: Date;
  engagedMs: number | null;
  deviceType: SiteDeviceType | null;
  os: string | null;
  region: string | null;
  city: string | null;
  countryCode?: string | null;
  channel?: SiteChannel | null;
  /** The visit's network quality ("4g", "3g"...), for speed breakdowns. */
  connection?: string | null;
  /** Only on the first page of a page load (later pages are client-side). */
  vitals?: SiteVitals | null;
};

export const siteEventTypeValues = [
  "search",
  "contact_click",
  "profile_view",
] as const;
export type SiteEventType = (typeof siteEventTypeValues)[number];

/**
 * Something a visitor did beyond viewing a page. Repeats the visit's
 * location and device so events can be filtered like page views.
 */
export type SiteEventDoc = {
  _id: string;
  type: SiteEventType;
  sessionId: string;
  visitorId: string;
  path: string;
  createdAt: Date;
  /** profile_view and contact_click: whose profile. */
  photographerId?: string | null;
  /** search: the filters used and how many photographers matched. */
  search: {
    query: string | null;
    location: string | null;
    specialities: string[];
    experience: string | null;
    sort: string | null;
    resultCount: number;
  } | null;
  /** contact_click: which photographer and how. */
  contact: {
    photographerId: string;
    method: "call" | "email";
    signedIn: boolean;
  } | null;
  deviceType: SiteDeviceType | null;
  os: string | null;
  region: string | null;
  city: string | null;
  countryCode: string | null;
  channel: SiteChannel | null;
  /** The website that brought the visit, if any. */
  referrerHost?: string | null;
};

export const siteSession = defineCollection({
  name: collectionName("site_session"),
  validator: jsonSchema(
    [
      "visitorId",
      "startedAt",
      "lastSeenAt",
      "pageviews",
      "engagedMs",
      "entryPath",
      "exitPath",
      "channel",
    ],
    {
      visitorId: field("string"),
      userId: nullableField("string"),
      isNewVisitor: field("bool"),
      startedAt: field("date"),
      lastSeenAt: field("date"),
      pageviews: intField(),
      engagedMs: field(["int", "long", "double"]),
      entryPath: field("string"),
      exitPath: field("string"),
      referrerHost: nullableField("string"),
      channel: enumField(siteChannelValues),
      utmSource: nullableField("string"),
      utmMedium: nullableField("string"),
      utmCampaign: nullableField("string"),
    },
  ),
  indexes: [
    {
      key: { startedAt: 1 },
      name: "site_session_started_ttl",
      expireAfterSeconds: RETENTION_SECONDS,
    },
    {
      key: { visitorId: 1, startedAt: -1 },
      name: "site_session_visitor_started_idx",
    },
    { key: { lastSeenAt: -1 }, name: "site_session_last_seen_idx" },
    {
      // Signed-in activity per account (admin sales segments).
      key: { userId: 1, startedAt: -1 },
      name: "site_session_user_started_idx",
      partialFilterExpression: { userId: { $type: "string" } },
    },
  ],
});

export const sitePageview = defineCollection({
  name: collectionName("site_pageview"),
  validator: jsonSchema(["anonymous", "path", "createdAt"], {
    anonymous: field("bool"),
    sessionId: nullableField("string"),
    visitorId: nullableField("string"),
    path: field("string"),
    createdAt: field("date"),
    engagedMs: nullableField(["int", "long", "double"]),
    deviceType: nullableField("string"),
    os: nullableField("string"),
    region: nullableField("string"),
    city: nullableField("string"),
  }),
  indexes: [
    {
      key: { createdAt: 1 },
      name: "site_pageview_created_ttl",
      expireAfterSeconds: RETENTION_SECONDS,
    },
    { key: { sessionId: 1 }, name: "site_pageview_session_idx" },
    {
      key: { "vitals.lcp": 1, createdAt: 1 },
      name: "site_pageview_vitals_idx",
      partialFilterExpression: { "vitals.lcp": { $exists: true } },
    },
    { key: { visitorId: 1 }, name: "site_pageview_visitor_idx" },
  ],
});

export const siteEvent = defineCollection({
  name: collectionName("site_event"),
  validator: jsonSchema(
    ["type", "sessionId", "visitorId", "path", "createdAt"],
    {
      type: enumField(siteEventTypeValues),
      sessionId: field("string"),
      visitorId: field("string"),
      path: field("string"),
      createdAt: field("date"),
    },
  ),
  indexes: [
    {
      key: { createdAt: 1 },
      name: "site_event_created_ttl",
      expireAfterSeconds: RETENTION_SECONDS,
    },
    { key: { type: 1, createdAt: 1 }, name: "site_event_type_created_idx" },
    {
      key: { photographerId: 1, type: 1, createdAt: 1 },
      name: "site_event_photographer_idx",
      partialFilterExpression: { photographerId: { $type: "string" } },
    },
    { key: { visitorId: 1 }, name: "site_event_visitor_idx" },
  ],
});
