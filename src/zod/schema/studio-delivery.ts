import z from "zod";
import { idValueSchema, requiredTextSchema } from "@/zod/helpers";

/**
 * Deliverables pages: a client-facing landing page per Studio project where
 * the photographer curates links (films, galleries, raw files) event by
 * event. Shared by the Mongo validator, the Hono routes and the editor.
 */

export const deliveryStatusValues = ["draft", "live", "archived"] as const;
export const deliveryThemeValues = ["classic", "noir", "heirloom"] as const;
export const deliveryFontValues = ["sans", "serif", "modern"] as const;
export const deliveryBlockTypeValues = [
  "heading",
  "link",
  "text",
  "divider",
] as const;

export type DeliveryStatus = (typeof deliveryStatusValues)[number];
export type DeliveryTheme = (typeof deliveryThemeValues)[number];
export type DeliveryFont = (typeof deliveryFontValues)[number];
export type DeliveryBlockType = (typeof deliveryBlockTypeValues)[number];

/** Public path segment: `/d/k3x9q2m`. */
export const DELIVERY_SLUG_PATTERN = /^[a-z0-9]{7}$/;

export const MAX_DELIVERY_BLOCKS = 80;

const blockId = z.string().regex(/^[a-zA-Z0-9_-]{6,40}$/);

const optionalString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

/** Empty while drafting (the card is hidden publicly until it has a URL). */
const linkUrl = z
  .string()
  .trim()
  .max(1000)
  .refine((value) => {
    if (!value) return true;
    try {
      const url = new URL(value);
      return url.protocol === "https:" || url.protocol === "http:";
    } catch {
      return false;
    }
  }, "Links must start with https://");

const headingBlockSchema = z.object({
  id: blockId,
  type: z.literal("heading"),
  enabled: z.boolean(),
  level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  text: z.string().trim().max(120),
});

const linkBlockSchema = z.object({
  id: blockId,
  type: z.literal("link"),
  enabled: z.boolean(),
  emoji: optionalString(16),
  label: z.string().trim().max(80),
  url: linkUrl,
  description: optionalString(160),
});

const textBlockSchema = z.object({
  id: blockId,
  type: z.literal("text"),
  enabled: z.boolean(),
  text: z.string().trim().max(1000),
});

const dividerBlockSchema = z.object({
  id: blockId,
  type: z.literal("divider"),
  enabled: z.boolean(),
});

export const deliveryBlockSchema = z.discriminatedUnion("type", [
  headingBlockSchema,
  linkBlockSchema,
  textBlockSchema,
  dividerBlockSchema,
]);

export type DeliveryBlock = z.infer<typeof deliveryBlockSchema>;
export type DeliveryHeadingBlock = z.infer<typeof headingBlockSchema>;
export type DeliveryLinkBlock = z.infer<typeof linkBlockSchema>;

const imageUrl = z
  .string()
  .trim()
  .url()
  .max(1000)
  .nullish()
  .transform((value) => value || null);

export const deliveryDesignSchema = z.object({
  avatarUrl: imageUrl,
  coverUrl: imageUrl,
  font: z.enum(deliveryFontValues),
  /** Accent hue (0–360) for link cards and highlights. */
  hue: z.number().int().min(0).max(360),
});

export type DeliveryDesign = z.infer<typeof deliveryDesignSchema>;

/** Everything the editor's Save button persists. */
export const deliveryContentInputSchema = z.object({
  name: requiredTextSchema("Page title").max(80),
  theme: z.enum(deliveryThemeValues),
  design: deliveryDesignSchema,
  blocks: z.array(deliveryBlockSchema).max(MAX_DELIVERY_BLOCKS),
});

export type DeliveryContentInput = z.infer<typeof deliveryContentInputSchema>;

export const deliveryCreateInputSchema = z.object({
  projectId: idValueSchema,
});

export const deliveryStatusInputSchema = z.object({
  status: z.enum(deliveryStatusValues),
});

export const deliveryPasswordInputSchema = z.object({
  password: z
    .string()
    .min(4, "Use at least 4 characters")
    .max(100, "Use at most 100 characters"),
  hint: optionalString(80),
});

export type DeliveryPasswordInput = z.infer<typeof deliveryPasswordInputSchema>;

export const deliverySlugParamSchema = z.object({
  slug: z.string().regex(DELIVERY_SLUG_PATTERN),
});

export const deliveryUnlockInputSchema = z.object({
  password: z.string().min(1, "Enter the password").max(100),
});
