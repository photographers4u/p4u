import type { PaymentMode } from "@/zod/schema/studio";
import {
  type InvoiceItem,
  type InvoiceKind,
  type InvoiceStatus,
  invoiceKindValues,
  invoiceStatusValues,
} from "@/zod/schema/studio-invoice";
import type { PrimaryKeyFields, TimestampFields } from "../helpers/base-column";
import { collectionName } from "../helpers/create-table";
import {
  defineCollection,
  enumField,
  field,
  jsonSchema,
  nullableField,
} from "../helpers/mongo";

/** One payment recorded against an invoice. */
export type StudioInvoicePayment = {
  id: string;
  amount: number;
  /** UTC midnight of the day it was received. */
  date: Date;
  mode: PaymentMode;
  reference: string | null;
  /** The matching Finances entry, so totals stay in one place. */
  transactionId: string;
  recordedAt: Date;
};

export type StudioInvoiceDoc = PrimaryKeyFields &
  TimestampFields & {
    studioId: string;
    projectId: string;
    /** Per-studio running number (studio.counters.invoice). */
    number: number;
    /** Prefix at the time of issue, so renaming it later doesn't renumber. */
    prefix: string;
    /** Secret for the client-facing link /i/[token]. */
    token: string;
    kind: InvoiceKind;
    splitId: string | null;
    title: string;
    clientName: string;
    clientPhone: string | null;
    clientEmail: string | null;
    items: InvoiceItem[];
    taxPercent: number;
    /** Items plus tax, rounded to whole rupees. */
    total: number;
    /** Sum of `payments`; kept in step on every change. */
    paid: number;
    dueDate: Date | null;
    notes: string | null;
    status: InvoiceStatus;
    payments: StudioInvoicePayment[];
    sentAt: Date | null;
    /** The client said they paid (public page); cleared when marked paid. */
    clientClaim: {
      reference: string | null;
      note: string | null;
      at: Date;
    } | null;
    /** Reminder emails already sent, so the daily job sends each once. */
    reminders?: { dueSoon?: Date; overdue?: Date };
  };

export const studioInvoice = defineCollection({
  name: collectionName("studio_invoice"),
  validator: jsonSchema(
    [
      "studioId",
      "projectId",
      "number",
      "token",
      "kind",
      "items",
      "total",
      "paid",
      "status",
      "payments",
    ],
    {
      studioId: field("string"),
      projectId: field("string"),
      number: field(["int", "long"]),
      token: field("string"),
      kind: enumField(invoiceKindValues),
      items: { bsonType: "array" },
      total: field(["int", "long", "double"]),
      paid: field(["int", "long", "double"]),
      dueDate: nullableField("date"),
      status: enumField(invoiceStatusValues),
      payments: { bsonType: "array" },
      createdAt: field("date"),
      updatedAt: field("date"),
    },
  ),
  indexes: [
    { key: { token: 1 }, name: "studio_invoice_token_unique", unique: true },
    {
      key: { studioId: 1, number: -1 },
      name: "studio_invoice_number_unique",
      unique: true,
    },
    {
      key: { studioId: 1, projectId: 1, createdAt: -1 },
      name: "studio_invoice_project_idx",
    },
    { key: { status: 1, dueDate: 1 }, name: "studio_invoice_due_idx" },
    {
      key: { "payments.transactionId": 1 },
      name: "studio_invoice_payment_txn_idx",
      sparse: true,
    },
  ],
});
