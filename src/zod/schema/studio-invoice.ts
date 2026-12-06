import z from "zod";
import { idValueSchema, requiredTextSchema } from "@/zod/helpers";
import {
  dateKeySchema,
  optionalText,
  paymentModeValues,
} from "@/zod/schema/studio";

/**
 * Invoices a studio sends its client (advance, instalments, final balance).
 * Record-only: the client pays outside P4U (UPI, bank, cash) and the studio
 * marks it paid. "part_paid", "paid" and "overdue" are derived from payments
 * and the due date, so only these are stored.
 */
export const invoiceStatusValues = ["draft", "sent", "void"] as const;
export type InvoiceStatus = (typeof invoiceStatusValues)[number];

/** What the client sees: stored status plus what payments add up to. */
export const invoiceDisplayStatusValues = [
  "draft",
  "sent",
  "part_paid",
  "paid",
  "overdue",
  "void",
] as const;
export type InvoiceDisplayStatus = (typeof invoiceDisplayStatusValues)[number];

export const invoiceKindValues = [
  "advance",
  "instalment",
  "final",
  "custom",
] as const;
export type InvoiceKind = (typeof invoiceKindValues)[number];

const amountSchema = z
  .number("Enter an amount")
  .int("Use whole rupees")
  .min(1, "Amount must be more than zero")
  .max(1_000_000_000);

export const invoiceItemSchema = z.object({
  description: requiredTextSchema("Item").max(200),
  amount: amountSchema,
});

export type InvoiceItem = z.infer<typeof invoiceItemSchema>;

export const invoiceInputSchema = z.object({
  projectId: idValueSchema,
  kind: z.enum(invoiceKindValues),
  /** The payment-plan instalment this invoice bills, if any. */
  splitId: z
    .string()
    .regex(/^[a-z0-9-]{6,40}$/i)
    .nullish()
    .transform((value) => value ?? null),
  title: requiredTextSchema("Title").max(120),
  items: z.array(invoiceItemSchema).min(1, "Add at least one item").max(30),
  /** GST in percent on top of the items; 0 when amounts already include it. */
  taxPercent: z.number().min(0).max(100),
  dueDate: z
    .union([z.literal(""), dateKeySchema])
    .nullish()
    .transform((value) => value || null),
  notes: optionalText(500),
  /** Send straight away (status "sent") instead of saving a draft. */
  send: z.boolean().optional(),
});

export type InvoiceInput = z.infer<typeof invoiceInputSchema>;

export const invoicePaymentInputSchema = z.object({
  amount: amountSchema,
  date: dateKeySchema,
  mode: z.enum(paymentModeValues),
  /** UPI reference / UTR, cheque number… */
  reference: optionalText(80),
});

export type InvoicePaymentInput = z.infer<typeof invoicePaymentInputSchema>;

export const invoiceStatusInputSchema = z.object({
  status: z.enum(["sent", "void"]),
});

/** The client's "I've paid" note from the public invoice page. */
export const invoicePaidClaimSchema = z.object({
  reference: optionalText(80),
  note: optionalText(300),
});

export type InvoicePaidClaim = z.infer<typeof invoicePaidClaimSchema>;

export const invoiceTokenParamSchema = z.object({
  token: z.string().regex(/^[a-z0-9]{24}$/),
});

export const invoicePaymentParamSchema = z.object({
  id: idValueSchema,
  paymentId: idValueSchema,
});
