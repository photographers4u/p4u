import { z } from "zod";
import { ANALYTICS_ID_PATTERN } from "@/lib/analytics/consent";

const analyticsId = z.string().regex(ANALYTICS_ID_PATTERN);

/** Site paths only: no query string, no fragment, bounded length. */
const pathSchema = z
  .string()
  .trim()
  .min(1)
  .max(300)
  .regex(/^\/[^?#\s]*$/);

const shortText = (max: number) => z.string().trim().max(max);

/**
 * What the browser can tell us that the User-Agent string can't: screen size
 * (used to narrow down the iPhone model, which Safari hides) and, in Chromium
 * browsers, User-Agent Client Hints (the real Android model and OS version).
 */
export const siteAnalyticsClientInfoSchema = z.object({
  screenWidth: z.number().int().min(0).max(20000),
  screenHeight: z.number().int().min(0).max(20000),
  pixelRatio: z.number().min(0).max(10),
  maxTouchPoints: z.number().int().min(0).max(100),
  language: shortText(35).nullable(),
  timezone: shortText(64).nullable(),
  hints: z
    .object({
      model: shortText(80).nullable(),
      platform: shortText(40).nullable(),
      platformVersion: shortText(40).nullable(),
      mobile: z.boolean().nullable(),
    })
    .nullable(),
  /** Network Information API, Chromium only. */
  connection: shortText(20).nullable().optional(),
  saveData: z.boolean().nullable().optional(),
});

export const siteAnalyticsSearchSchema = z.object({
  query: shortText(100).nullable(),
  location: shortText(60).nullable(),
  specialities: z.array(shortText(60)).max(20),
  experience: shortText(10).nullable(),
  sort: shortText(30).nullable(),
  resultCount: z.number().int().min(0).max(1_000_000),
});

export const siteAnalyticsContactSchema = z.object({
  photographerId: z.string().trim().uuid(),
  method: z.enum(["call", "email"]),
  signedIn: z.boolean(),
});

const vitalValue = z.number().min(0).max(600_000).nullable();

export const siteAnalyticsUtmSchema = z.object({
  source: shortText(100).nullable(),
  medium: shortText(100).nullable(),
  campaign: shortText(150).nullable(),
});

export const siteAnalyticsCollectSchema = z.discriminatedUnion("kind", [
  // A page view by a visitor who hasn't declined analytics.
  z.object({
    kind: z.literal("pageview"),
    visitorId: analyticsId,
    sessionId: analyticsId,
    pageviewId: analyticsId,
    path: pathSchema,
    /** Only on the first page view of a session. */
    referrer: z.string().trim().max(500).nullable(),
    utm: siteAnalyticsUtmSchema.nullable(),
    client: siteAnalyticsClientInfoSchema,
    isNewVisitor: z.boolean(),
  }),
  // Leaving a page: how long it was visible.
  z.object({
    kind: z.literal("leave"),
    sessionId: analyticsId,
    pageviewId: analyticsId,
    engagedMs: z
      .number()
      .int()
      .min(0)
      .max(24 * 60 * 60 * 1000),
  }),
  // A page view by a visitor who declined analytics: a bare count.
  z.object({
    kind: z.literal("anonymous"),
    path: pathSchema,
  }),
  // Still on the site (sent every minute while the tab is visible), so the
  // live view can count people who are reading a page.
  z.object({
    kind: z.literal("ping"),
    sessionId: analyticsId,
    visitorId: analyticsId,
  }),
  // Core Web Vitals for the page load that started on `pageviewId`.
  z.object({
    kind: z.literal("vitals"),
    sessionId: analyticsId,
    pageviewId: analyticsId,
    lcp: vitalValue.optional(),
    inp: vitalValue.optional(),
    cls: z.number().min(0).max(100).nullable().optional(),
    fcp: vitalValue.optional(),
    ttfb: vitalValue.optional(),
  }),
  z.object({
    kind: z.literal("search"),
    sessionId: analyticsId,
    visitorId: analyticsId,
    path: pathSchema,
    search: siteAnalyticsSearchSchema,
  }),
  // A real person opened a photographer profile (sent from the browser, so
  // crawlers and prefetches don't count).
  z.object({
    kind: z.literal("profile_view"),
    sessionId: analyticsId,
    visitorId: analyticsId,
    path: pathSchema,
    photographerId: z.string().trim().uuid(),
  }),
  z.object({
    kind: z.literal("contact_click"),
    sessionId: analyticsId,
    visitorId: analyticsId,
    path: pathSchema,
    contact: siteAnalyticsContactSchema,
  }),
]);

export const siteAnalyticsLocationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  accuracyMeters: z.number().min(0).max(1_000_000).nullable(),
  /** Absent when the visitor declined analytics: look up, don't store. */
  visitorId: analyticsId.nullable(),
  sessionId: analyticsId.nullable(),
});

export const siteAnalyticsForgetSchema = z.object({
  visitorId: analyticsId,
});

export type SiteAnalyticsClientInfo = z.infer<
  typeof siteAnalyticsClientInfoSchema
>;
export type SiteAnalyticsUtm = z.infer<typeof siteAnalyticsUtmSchema>;
export type SiteAnalyticsCollectInput = z.infer<
  typeof siteAnalyticsCollectSchema
>;
export type SiteAnalyticsLocationInput = z.infer<
  typeof siteAnalyticsLocationSchema
>;
export type SiteAnalyticsSearch = z.infer<typeof siteAnalyticsSearchSchema>;
export type SiteAnalyticsContact = z.infer<typeof siteAnalyticsContactSchema>;
