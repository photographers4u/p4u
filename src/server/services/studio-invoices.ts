import "server-only";

import { customAlphabet } from "nanoid";
import { env } from "@/lib/env";
import {
  DEFAULT_INVOICE_SETTINGS,
  dateKeyToDate,
  dateToKey,
  formatDay,
  formatInr,
  todayKey,
} from "@/lib/studio";
import {
  formatInvoiceNumber,
  invoiceDisplayStatus,
  invoiceTotals,
} from "@/lib/studio-invoice";
import { collections, withTransaction } from "@/server/db";
import { studioProjectDal } from "@/server/db/dal/studio";
import { newId, timestampFields } from "@/server/db/helpers/base-column";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import {
  isDuplicateKeyError,
  type RecordOf,
  toRecord,
} from "@/server/db/helpers/mongo";
import type {
  StudioInvoiceDoc,
  StudioInvoicePayment,
  StudioTransactionDoc,
} from "@/server/db/schema";
import { requireStudio } from "@/server/services/studio";
import {
  notifyClient,
  notifyStudioOwner,
} from "@/server/services/studio-notify";
import type {
  InvoiceDisplayStatus,
  InvoiceInput,
  InvoicePaidClaim,
  InvoicePaymentInput,
} from "@/zod/schema/studio-invoice";

export type StudioInvoiceRecord = RecordOf<StudioInvoiceDoc>;

const newToken = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 24);

function appUrl(path: string) {
  return `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}${path}`;
}

export function invoiceLink(token: string) {
  return appUrl(`/i/${token}`);
}

/** Record plus the derived status and balance every screen needs. */
export function withStatus(invoice: StudioInvoiceRecord, today = todayKey()) {
  return {
    ...invoice,
    balance: Math.max(0, invoice.total - invoice.paid),
    displayStatus: invoiceDisplayStatus(invoice, today),
    displayNumber: formatInvoiceNumber(invoice.prefix, invoice.number),
  };
}

export type StudioInvoiceView = ReturnType<typeof withStatus>;

/**
 * Next invoice number, atomically: one past the higher of the counter and
 * the "next number" in Settings (so a studio moving from paper invoices can
 * continue its series). Studios issuing their first invoice are seeded from
 * any invoices already stored.
 */
async function nextInvoiceNumber(studioId: string) {
  const last = await collections.studioInvoice.findOne(
    { studioId },
    { sort: { number: -1 }, projection: { number: 1 } },
  );
  const updated = await collections.studio.findOneAndUpdate(
    { _id: studioId },
    [
      {
        $set: {
          "counters.invoice": {
            $add: [
              {
                $max: [
                  { $ifNull: ["$counters.invoice", last?.number ?? 0] },
                  {
                    $subtract: [
                      { $ifNull: ["$invoiceSettings.nextNumber", 1] },
                      1,
                    ],
                  },
                ],
              },
              1,
            ],
          },
        },
      },
    ],
    { returnDocument: "after", projection: { counters: 1 } },
  );
  const value = updated?.counters?.invoice;
  if (typeof value !== "number") throw new NotFoundError("Studio not found.");
  return value;
}

async function requireInvoice(studioId: string, id: string) {
  const doc = await collections.studioInvoice.findOne({ _id: id, studioId });
  if (!doc) throw new NotFoundError("Invoice not found.");
  return doc;
}

export async function listInvoices(
  studioId: string,
  filters: {
    projectId?: string;
    status?: InvoiceDisplayStatus | "unpaid";
    limit?: number;
  } = {},
) {
  const query: Record<string, unknown> = { studioId };
  if (filters.projectId) query.projectId = filters.projectId;
  const today = todayKey();
  const todayDate = dateKeyToDate(today);
  switch (filters.status) {
    case "draft":
    case "void":
      query.status = filters.status;
      break;
    case "paid":
      query.status = { $ne: "void" };
      query.$expr = { $gte: ["$paid", "$total"] };
      break;
    case "overdue":
      query.status = "sent";
      query.dueDate = { $lt: todayDate };
      query.$expr = { $lt: ["$paid", "$total"] };
      break;
    case "part_paid":
      query.status = "sent";
      query.paid = { $gt: 0 };
      query.$expr = { $lt: ["$paid", "$total"] };
      break;
    case "sent":
    case "unpaid":
      query.status = "sent";
      query.$expr = { $lt: ["$paid", "$total"] };
      break;
  }
  const rows = await collections.studioInvoice
    .find(query)
    .sort({ createdAt: -1 })
    .limit(Math.min(filters.limit ?? 100, 2000))
    .toArray();
  return rows.map((row) => withStatus(toRecord(row), today));
}

/** Money billed, collected and outstanding across sent invoices. */
export async function getInvoiceSummary(studioId: string) {
  const todayDate = dateKeyToDate(todayKey());
  const [row] = await collections.studioInvoice
    .aggregate<{
      outstanding: number;
      overdue: number;
      overdueCount: number;
      openCount: number;
    }>([
      { $match: { studioId, status: "sent" } },
      { $set: { balance: { $max: [0, { $subtract: ["$total", "$paid"] }] } } },
      { $match: { balance: { $gt: 0 } } },
      {
        $group: {
          _id: null,
          outstanding: { $sum: "$balance" },
          openCount: { $sum: 1 },
          overdue: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ["$dueDate", null] },
                    { $lt: ["$dueDate", todayDate] },
                  ],
                },
                "$balance",
                0,
              ],
            },
          },
          overdueCount: {
            $sum: {
              $cond: [
                {
                  $and: [
                    { $ne: ["$dueDate", null] },
                    { $lt: ["$dueDate", todayDate] },
                  ],
                },
                1,
                0,
              ],
            },
          },
        },
      },
    ])
    .toArray();
  return row ?? { outstanding: 0, overdue: 0, overdueCount: 0, openCount: 0 };
}

export async function getInvoice(userId: string, id: string) {
  const studio = await requireStudio(userId);
  return withStatus(toRecord(await requireInvoice(studio.id, id)));
}

export async function createInvoice(userId: string, input: InvoiceInput) {
  const studio = await requireStudio(userId);
  const project = await studioProjectDal.get(studio.id, input.projectId);
  if (!project) throw new NotFoundError("Project not found.");
  if (
    input.splitId &&
    !project.paymentSplits?.some((split) => split.id === input.splitId)
  ) {
    throw new BadRequestError("That instalment isn't in the payment plan.");
  }

  const { total } = invoiceTotals(input.items, input.taxPercent);
  const prefix = (studio.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS).prefix;

  // A racing create can't take the same number (atomic counter), but the
  // unique index is the backstop; retry once on the rare collision.
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const doc: StudioInvoiceDoc = {
      _id: newId(),
      studioId: studio.id,
      projectId: project.id,
      number: await nextInvoiceNumber(studio.id),
      prefix,
      token: newToken(),
      kind: input.kind,
      splitId: input.splitId,
      title: input.title,
      clientName: project.clientName,
      clientPhone: project.clientPhone,
      clientEmail: project.clientEmail,
      items: input.items,
      taxPercent: input.taxPercent,
      total,
      paid: 0,
      dueDate: input.dueDate ? dateKeyToDate(input.dueDate) : null,
      notes: input.notes,
      status: input.send ? "sent" : "draft",
      payments: [],
      sentAt: input.send ? new Date() : null,
      clientClaim: null,
      ...timestampFields(),
    };
    try {
      await collections.studioInvoice.insertOne(doc);
      if (input.send) await emailInvoiceToClient(studio.name, doc);
      return withStatus(toRecord(doc));
    } catch (error) {
      if (!isDuplicateKeyError(error) || attempt === 2) throw error;
    }
  }
  throw new ConflictError("Couldn't number the invoice. Try again.");
}

/** Edits are allowed until money is recorded against the invoice. */
export async function updateInvoice(
  userId: string,
  id: string,
  input: InvoiceInput,
) {
  const studio = await requireStudio(userId);
  const current = await requireInvoice(studio.id, id);
  if (current.status === "void") {
    throw new BadRequestError("This invoice is cancelled.");
  }
  if (current.payments.length > 0) {
    throw new BadRequestError(
      "Payments are recorded on this invoice. Remove them before editing.",
    );
  }
  const { total } = invoiceTotals(input.items, input.taxPercent);
  const sendNow = Boolean(input.send) && current.status === "draft";
  const updated = await collections.studioInvoice.findOneAndUpdate(
    { _id: id, studioId: studio.id, payments: { $size: 0 } },
    {
      $set: {
        kind: input.kind,
        title: input.title,
        items: input.items,
        taxPercent: input.taxPercent,
        total,
        dueDate: input.dueDate ? dateKeyToDate(input.dueDate) : null,
        notes: input.notes,
        ...(sendNow ? { status: "sent" as const, sentAt: new Date() } : {}),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!updated)
    throw new ConflictError("The invoice changed. Reload and retry.");
  if (sendNow) await emailInvoiceToClient(studio.name, updated);
  return withStatus(toRecord(updated));
}

export async function setInvoiceStatus(
  userId: string,
  id: string,
  status: "sent" | "void",
) {
  const studio = await requireStudio(userId);
  const current = await requireInvoice(studio.id, id);
  if (status === "void" && current.payments.length > 0) {
    throw new BadRequestError(
      "Payments are recorded on this invoice. Remove them before cancelling.",
    );
  }
  if (status === "sent" && current.status === "void") {
    throw new BadRequestError("A cancelled invoice can't be sent.");
  }
  const updated = await collections.studioInvoice.findOneAndUpdate(
    {
      _id: id,
      studioId: studio.id,
      ...(status === "void" ? { payments: { $size: 0 } } : {}),
    },
    {
      $set: {
        status,
        ...(status === "sent" && !current.sentAt ? { sentAt: new Date() } : {}),
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!updated)
    throw new ConflictError("The invoice changed. Reload and retry.");
  if (status === "sent" && current.status === "draft") {
    await emailInvoiceToClient(studio.name, updated);
  }
  return withStatus(toRecord(updated));
}

export async function deleteInvoice(userId: string, id: string) {
  const studio = await requireStudio(userId);
  const deleted = await collections.studioInvoice.findOneAndDelete({
    _id: id,
    studioId: studio.id,
    payments: { $size: 0 },
  });
  if (!deleted) {
    throw new BadRequestError(
      "Only invoices without payments can be deleted. Cancel it instead.",
    );
  }
  return toRecord(deleted);
}

/**
 * "Mark paid": records money against the invoice and adds the same payment
 * to Finances, in one transaction so the two never disagree.
 */
export async function recordInvoicePayment(
  userId: string,
  id: string,
  input: InvoicePaymentInput,
) {
  const studio = await requireStudio(userId);
  const invoice = await requireInvoice(studio.id, id);
  if (invoice.status === "void") {
    throw new BadRequestError("This invoice is cancelled.");
  }
  const balance = invoice.total - invoice.paid;
  if (input.amount > balance) {
    throw new BadRequestError(
      `Only ${formatInr(balance)} is due on this invoice.`,
    );
  }

  const number = formatInvoiceNumber(invoice.prefix, invoice.number);
  const now = new Date();
  const transaction: StudioTransactionDoc = {
    _id: newId(),
    studioId: studio.id,
    kind: "payment",
    projectId: invoice.projectId,
    memberId: null,
    category: null,
    mode: input.mode,
    amount: input.amount,
    date: dateKeyToDate(input.date),
    description: `${number} · ${invoice.title}${input.reference ? ` (ref ${input.reference})` : ""}`,
    createdAt: now,
    updatedAt: now,
  };
  const payment: StudioInvoicePayment = {
    id: newId(),
    amount: input.amount,
    date: transaction.date,
    mode: input.mode,
    reference: input.reference,
    transactionId: transaction._id,
    recordedAt: now,
  };

  const updated = await withTransaction(async (session) => {
    const doc = await collections.studioInvoice.findOneAndUpdate(
      {
        _id: id,
        studioId: studio.id,
        status: { $ne: "void" },
        // Guards against two people marking the same balance paid at once.
        $expr: { $lte: [{ $add: ["$paid", input.amount] }, "$total"] },
      },
      {
        $push: { payments: payment },
        $inc: { paid: input.amount },
        // Recording a payment means the invoice was shared.
        $set: {
          status: "sent",
          clientClaim: null,
          updatedAt: now,
          ...(invoice.sentAt ? {} : { sentAt: now }),
        },
      },
      { returnDocument: "after", session },
    );
    if (!doc) {
      throw new ConflictError(
        "Someone else just recorded a payment. Reload and check the balance.",
      );
    }
    await collections.studioTransaction.insertOne(transaction, { session });
    return doc;
  });

  if (updated.paid >= updated.total) {
    await emailReceipt(studio.name, updated, payment);
  }
  return withStatus(toRecord(updated));
}

export async function removeInvoicePayment(
  userId: string,
  id: string,
  paymentId: string,
) {
  const studio = await requireStudio(userId);
  const invoice = await requireInvoice(studio.id, id);
  const payment = invoice.payments.find((row) => row.id === paymentId);
  if (!payment) throw new NotFoundError("Payment not found.");

  const updated = await withTransaction(async (session) => {
    const doc = await collections.studioInvoice.findOneAndUpdate(
      { _id: id, studioId: studio.id, "payments.id": paymentId },
      {
        $pull: { payments: { id: paymentId } },
        $inc: { paid: -payment.amount },
        $set: { updatedAt: new Date() },
      },
      { returnDocument: "after", session },
    );
    if (!doc) throw new ConflictError("The payment was already removed.");
    await collections.studioTransaction.deleteOne(
      { _id: payment.transactionId, studioId: studio.id },
      { session },
    );
    return doc;
  });
  return withStatus(toRecord(updated));
}

/**
 * Keeps invoices right when a payment is deleted from Finances instead of
 * from the invoice. Called by deleteTransaction.
 */
export async function detachTransactionFromInvoice(
  studioId: string,
  transactionId: string,
) {
  const invoice = await collections.studioInvoice.findOne(
    { studioId, "payments.transactionId": transactionId },
    { projection: { payments: 1 } },
  );
  const payment = invoice?.payments.find(
    (row) => row.transactionId === transactionId,
  );
  if (!invoice || !payment) return;
  await collections.studioInvoice.updateOne(
    { _id: invoice._id, "payments.id": payment.id },
    {
      $pull: { payments: { id: payment.id } },
      $inc: { paid: -payment.amount },
      $set: { updatedAt: new Date() },
    },
  );
}

// ---------------------------------------------------------------------------
// Client side (public link)
// ---------------------------------------------------------------------------

export async function getPublicInvoice(token: string) {
  const doc = await collections.studioInvoice.findOne({ token });
  // Drafts aren't shared yet; treat them like a bad link.
  if (!doc || doc.status === "draft") return null;
  const studio = await collections.studio.findOne(
    { _id: doc.studioId },
    { projection: { name: 1, phone: 1, city: 1, invoiceSettings: 1 } },
  );
  const settings = studio?.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS;
  const {
    studioId: _s,
    projectId: _p,
    payments,
    reminders: _r,
    ...rest
  } = withStatus(toRecord(doc));
  return {
    invoice: {
      ...rest,
      // Clients see what they paid, not internal ids.
      payments: payments.map(({ amount, date, mode }) => ({
        amount,
        date,
        mode,
      })),
    },
    studio: {
      name: studio?.name ?? "Your photographer",
      phone: studio?.phone ?? null,
      city: studio?.city ?? null,
      gstNumber: settings.gstNumber,
      bankDetails: settings.bankDetails,
      terms: settings.terms,
      notes: settings.notes,
      showAmountInWords: settings.showAmountInWords,
      upiId: settings.upiId ?? null,
      upiName: settings.upiName || studio?.name || null,
      upiQrUrl: settings.upiQrUrl ?? null,
    },
  };
}

export type PublicInvoice = NonNullable<
  Awaited<ReturnType<typeof getPublicInvoice>>
>;

/** The client taps "I've paid": the studio confirms before it counts. */
export async function claimInvoicePaid(token: string, claim: InvoicePaidClaim) {
  const doc = await collections.studioInvoice.findOneAndUpdate(
    { token, status: "sent", $expr: { $lt: ["$paid", "$total"] } },
    {
      $set: {
        clientClaim: { ...claim, at: new Date() },
        updatedAt: new Date(),
      },
    },
    { returnDocument: "after" },
  );
  if (!doc) {
    throw new BadRequestError("This invoice isn't waiting for a payment.");
  }
  const number = formatInvoiceNumber(doc.prefix, doc.number);
  const balance = formatInr(doc.total - doc.paid);
  await notifyStudioOwner(
    doc.studioId,
    {
      type: "invoice_payment_claimed",
      title: `${doc.clientName} says ${number} is paid`,
      body: claim.reference
        ? `${balance} · ref ${claim.reference}. Check and mark it paid.`
        : `${balance}. Check your account and mark it paid.`,
      link: `/studio/invoices?open=${doc._id}`,
    },
    {
      email: {
        subject: `${doc.clientName} paid ${number}?`,
        preview: `${doc.clientName} says they paid ${balance}`,
        heading: "A client says they've paid",
        lines: [
          `${doc.clientName} marked ${number} (${doc.title}) as paid: ${balance}.`,
          claim.reference ? `Reference / UTR: ${claim.reference}` : null,
          claim.note ? `“${claim.note}”` : null,
          "Check your bank or UPI app, then mark it paid in Studio so your finances stay right.",
        ].filter((line): line is string => Boolean(line)),
        cta: { label: "Open invoices", url: appUrl("/studio/invoices") },
      },
    },
  );
  return withStatus(toRecord(doc));
}

// ---------------------------------------------------------------------------
// Emails
// ---------------------------------------------------------------------------

async function emailInvoiceToClient(studioName: string, doc: StudioInvoiceDoc) {
  const number = formatInvoiceNumber(doc.prefix, doc.number);
  await notifyClient(doc.clientEmail, {
    email: {
      subject: `Invoice ${number} from ${studioName}`,
      preview: `${formatInr(doc.total - doc.paid)} due${doc.dueDate ? ` by ${formatDay(doc.dueDate)}` : ""}`,
      heading: `Invoice ${number}`,
      lines: [
        `Hi ${doc.clientName},`,
        `${studioName} has sent you an invoice for ${doc.title}: ${formatInr(doc.total - doc.paid)}${doc.dueDate ? `, due ${formatDay(doc.dueDate, "long")}` : ""}.`,
        "You can pay by UPI from the invoice page and download a PDF copy.",
      ],
      cta: { label: "View invoice", url: invoiceLink(doc.token) },
      footnote: "Sent by Photographers4U on behalf of the studio.",
    },
  });
}

async function emailReceipt(
  studioName: string,
  doc: StudioInvoiceDoc,
  payment: StudioInvoicePayment,
) {
  const number = formatInvoiceNumber(doc.prefix, doc.number);
  await notifyClient(doc.clientEmail, {
    email: {
      subject: `Payment received for ${number}`,
      preview: `${studioName} received ${formatInr(payment.amount)}`,
      heading: "Payment received, thank you",
      lines: [
        `Hi ${doc.clientName},`,
        `${studioName} has received your payment of ${formatInr(payment.amount)} for ${number} (${doc.title}). This invoice is now fully paid.`,
      ],
      cta: { label: "View receipt", url: invoiceLink(doc.token) },
      footnote: "Sent by Photographers4U on behalf of the studio.",
    },
  });
}

/** Days before the due date that the "due soon" reminder goes out. */
const DUE_SOON_DAYS = 2;

/**
 * Daily: emails clients two days before an invoice is due and once when it
 * becomes overdue (the studio gets an in-app alert for overdue ones). Each
 * reminder is claimed atomically, so a retried run sends nothing twice.
 */
export async function runInvoiceReminders() {
  const today = todayKey();
  const todayDate = dateKeyToDate(today);
  const soonDate = dateKeyToDate(today);
  soonDate.setUTCDate(soonDate.getUTCDate() + DUE_SOON_DAYS);

  const candidates = await collections.studioInvoice
    .find({
      status: "sent",
      dueDate: { $ne: null, $lte: soonDate },
      $expr: { $lt: ["$paid", "$total"] },
      $or: [
        { "reminders.overdue": { $exists: false } },
        { "reminders.dueSoon": { $exists: false } },
      ],
    })
    .limit(1000)
    .toArray();

  const studioNames = new Map<string, string>();
  async function studioName(id: string) {
    if (!studioNames.has(id)) {
      const studio = await collections.studio.findOne(
        { _id: id },
        { projection: { name: 1 } },
      );
      studioNames.set(id, studio?.name ?? "Your photographer");
    }
    return studioNames.get(id) as string;
  }

  let dueSoon = 0;
  let overdue = 0;
  for (const doc of candidates) {
    if (!doc.dueDate) continue;
    const isOverdue = doc.dueDate < todayDate;
    const key = isOverdue ? "overdue" : "dueSoon";
    if (doc.reminders?.[key]) continue;
    const claimed = await collections.studioInvoice.updateOne(
      { _id: doc._id, [`reminders.${key}`]: { $exists: false } },
      { $set: { [`reminders.${key}`]: new Date() } },
    );
    if (claimed.modifiedCount === 0) continue;

    const name = await studioName(doc.studioId);
    const number = formatInvoiceNumber(doc.prefix, doc.number);
    const balance = formatInr(doc.total - doc.paid);
    await notifyClient(doc.clientEmail, {
      email: {
        subject: isOverdue
          ? `Reminder: ${number} from ${name} is overdue`
          : `${number} from ${name} is due ${formatDay(doc.dueDate)}`,
        preview: `${balance} ${isOverdue ? "overdue" : "due soon"}`,
        heading: isOverdue ? "Your invoice is overdue" : "A friendly reminder",
        lines: [
          `Hi ${doc.clientName},`,
          isOverdue
            ? `${balance} on ${number} (${doc.title}) was due on ${formatDay(doc.dueDate, "long")}.`
            : `${balance} on ${number} (${doc.title}) is due on ${formatDay(doc.dueDate, "long")}.`,
          "You can pay by UPI from the invoice page. Already paid? Tap “I've paid” there so they know.",
        ],
        cta: { label: "View invoice", url: invoiceLink(doc.token) },
        footnote: "Sent by Photographers4U on behalf of the studio.",
      },
    });
    if (isOverdue) {
      await notifyStudioOwner(doc.studioId, {
        type: "invoice_overdue",
        title: `${number} is overdue`,
        body: `${doc.clientName} still owes ${balance}. We've reminded them by email.`,
        link: `/studio/invoices?status=overdue`,
      });
      overdue += 1;
    } else {
      dueSoon += 1;
    }
  }
  return {
    candidates: candidates.length,
    dueSoon,
    overdue,
    today: dateToKey(todayDate),
  };
}
