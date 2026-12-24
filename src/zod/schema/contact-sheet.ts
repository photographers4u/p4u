import z from "zod";
import { MAX_SHEET_FILE_BYTES, SHEET_UPLOAD_BATCH } from "@/lib/contact-sheet";
import { normalizePhoneNumber } from "@/lib/phone";
import { idValueSchema, requiredTextSchema } from "@/zod/helpers";

/** Contact Sheet API inputs (Studio side and the client page /s/[slug]). */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || null);

const phoneSchema = z
  .string()
  .trim()
  .min(1, "Client WhatsApp number is required")
  .transform((value, ctx) => {
    const phone = normalizePhoneNumber(value);
    if (!phone) {
      ctx.addIssue({
        code: "custom",
        message: "Enter a valid 10-digit mobile number",
      });
      return z.NEVER;
    }
    return phone;
  });

const pinSchema = z
  .string()
  .trim()
  .regex(/^\d{4}$/, "PIN must be 4 digits")
  .nullish()
  .transform((value) => value || null);

const limitSchema = z
  .number()
  .int()
  .min(1, "Limit must be at least 1")
  .max(10_000)
  .nullish()
  .transform((value) => value ?? null);

export const sheetCreateInputSchema = z.object({
  title: requiredTextSchema("Title").max(120),
  clientName: requiredTextSchema("Client name").max(120),
  clientPhone: phoneSchema,
  clientEmail: z
    .email("Enter a valid email")
    .max(200)
    .nullish()
    .or(z.literal(""))
    .transform((value) => value || null),
  projectId: idValueSchema.nullish().transform((value) => value ?? null),
  watermark: z.boolean().default(true),
  selectionLimit: limitSchema,
  pin: pinSchema,
});
export type SheetCreateInput = z.infer<typeof sheetCreateInputSchema>;

export const sheetUpdateInputSchema = z.object({
  title: requiredTextSchema("Title").max(120).optional(),
  clientName: requiredTextSchema("Client name").max(120).optional(),
  clientEmail: z
    .email("Enter a valid email")
    .max(200)
    .nullish()
    .or(z.literal(""))
    .transform((value) => (value === undefined ? undefined : value || null)),
  watermark: z.boolean().optional(),
  selectionLimit: limitSchema.optional(),
  pin: pinSchema.optional(),
  message: optionalText(600).optional(),
});
export type SheetUpdateInput = z.infer<typeof sheetUpdateInputSchema>;

export const sheetUploadInputSchema = z.object({
  kind: z.enum(["original", "edit"]),
  setName: optionalText(60),
  files: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(200),
        size: z.number().int().min(1).max(MAX_SHEET_FILE_BYTES),
        type: z.string().trim().max(100).default(""),
      }),
    )
    .min(1)
    .max(SHEET_UPLOAD_BATCH),
});
export type SheetUploadInput = z.infer<typeof sheetUploadInputSchema>;

export const sheetUploadCompleteSchema = z.object({
  kind: z.enum(["original", "edit"]),
  photoIds: z.array(idValueSchema).min(1).max(SHEET_UPLOAD_BATCH),
});

export const sheetPhotoIdsSchema = z.object({
  photoIds: z.array(idValueSchema).min(1).max(500),
});

export const sheetZipInputSchema = z.object({
  which: z.enum(["selected", "finals"]),
});

export const sheetPhotoParamSchema = z.object({
  id: idValueSchema,
  photoId: idValueSchema,
});

// Client page (/s/[slug])

export const sheetSlugParamSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]{10}$/),
});

export const sheetPublicPhotoParamSchema = z.object({
  slug: z.string().regex(/^[a-z0-9]{10}$/),
  photoId: idValueSchema,
});

export const sheetUnlockInputSchema = z.object({
  pin: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Enter the 4-digit PIN"),
});

export const sheetLoveInputSchema = z.object({ loved: z.boolean() });

export const sheetNoteInputSchema = z.object({ note: optionalText(300) });

export const sheetSubmitInputSchema = z.object({
  message: optionalText(600),
});
