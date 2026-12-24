import z from "zod";
import { planIntervalValues } from "@/lib/plans";
import { idValueSchema } from "@/zod/helpers";

export const entitlementsSchema = z.object({
  contactSheet: z.boolean(),
  maxActiveSheets: z.number().int().min(0).max(10_000),
  storageGb: z.number().int().min(0).max(100_000),
  rawUploads: z.boolean(),
  searchBoost: z.number().min(0).max(1),
  verifiedBadge: z.boolean(),
});

export const planInputSchema = z.object({
  name: z.string().trim().min(2, "Name the plan").max(40),
  description: z.string().trim().max(200).nullable(),
  /** Whole rupees; UPI Autopay needs at least ₹1. */
  priceRupees: z.number().int().min(1, "At least ₹1").max(500_000),
  interval: z.enum(planIntervalValues),
  trialDays: z.number().int().min(0).max(30),
  isActive: z.boolean(),
  sortOrder: z.number().int().min(0).max(1000),
  features: z.array(z.string().trim().min(1).max(80)).max(8),
  entitlements: entitlementsSchema,
});
export type PlanInput = z.infer<typeof planInputSchema>;

export const checkoutInputSchema = z.object({
  planId: idValueSchema,
  /** The app can't share the browser's login, so it returns to a public page. */
  source: z.enum(["web", "app"]).optional(),
});

export const compInputSchema = z.object({
  /** Studio owner's WhatsApp number, or the studio's P4U profile slug. */
  owner: z.string().trim().min(3).max(120),
  planId: idValueSchema,
  months: z.number().int().min(1).max(36),
  note: z.string().trim().max(200).nullable(),
});
export type CompInput = z.infer<typeof compInputSchema>;
