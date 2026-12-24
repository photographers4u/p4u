import { z } from "zod";
import { idValueSchema } from "@/zod/helpers";

export const adminBroadcastStatusValues = [
  "scheduled",
  "sending",
  "sent",
  "cancelled",
  "failed",
] as const;
export type AdminBroadcastStatus = (typeof adminBroadcastStatusValues)[number];

export const ADMIN_BROADCAST_TITLE_MAX = 80;
export const ADMIN_BROADCAST_BODY_MAX = 500;
/** How far ahead a notification can be scheduled. */
export const ADMIN_BROADCAST_MAX_DAYS_AHEAD = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

/** A path on this site ("/studio/billing") or an https URL. */
export function isValidBroadcastLink(link: string) {
  if (link.startsWith("/")) return !link.startsWith("//");
  try {
    return new URL(link).protocol === "https:";
  } catch {
    return false;
  }
}

export const adminBroadcastAudienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("user"), userId: idValueSchema }),
  z.object({ kind: z.literal("all") }),
]);
export type AdminBroadcastAudience = z.infer<
  typeof adminBroadcastAudienceSchema
>;

export const createAdminBroadcastSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, "Title is required")
      .max(ADMIN_BROADCAST_TITLE_MAX, "Keep the title under 80 characters"),
    body: z
      .string()
      .trim()
      .min(1, "Message is required")
      .max(ADMIN_BROADCAST_BODY_MAX, "Keep the message under 500 characters"),
    link: z
      .string()
      .trim()
      .max(500)
      .nullish()
      .transform((value) => value || null)
      .refine((value) => value === null || isValidBroadcastLink(value), {
        message: "Link must be a site path like /studio or an https:// URL",
      }),
    audience: adminBroadcastAudienceSchema,
    /** Omit to send now. An ISO timestamp; stored as UTC. */
    sendAt: z.iso.datetime({ offset: true }).nullish(),
  })
  .superRefine((value, ctx) => {
    if (!value.sendAt) return;
    const at = new Date(value.sendAt).getTime();
    const now = Date.now();
    if (at <= now) {
      ctx.addIssue({
        code: "custom",
        path: ["sendAt"],
        message: "Pick a time in the future",
      });
    } else if (at > now + ADMIN_BROADCAST_MAX_DAYS_AHEAD * DAY_MS) {
      ctx.addIssue({
        code: "custom",
        path: ["sendAt"],
        message: `Schedule at most ${ADMIN_BROADCAST_MAX_DAYS_AHEAD} days ahead`,
      });
    }
  });
export type CreateAdminBroadcastInput = z.input<
  typeof createAdminBroadcastSchema
>;
export type CreateAdminBroadcastData = z.output<
  typeof createAdminBroadcastSchema
>;

export const listAdminBroadcastsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const adminBroadcastIdParamsSchema = z.object({ id: idValueSchema });
