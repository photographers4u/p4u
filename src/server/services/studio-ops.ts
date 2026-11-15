import "server-only";

import { customAlphabet } from "nanoid";
import {
  allocateSplits,
  DEFAULT_QUOTE_SETTINGS,
  dateKeyToDate,
  dateToKey,
  projectGrandTotal,
  quotationTotals,
  todayKey,
} from "@/lib/studio";
import { standardContractSections } from "@/lib/studio-contract";
import { collections } from "@/server/db";
import {
  type StudioRecord,
  studioEnquiryDal,
  studioMemberDal,
  studioProjectDal,
} from "@/server/db/dal/studio";
import {
  type StudioQuotationRecord,
  studioClientRequestDal,
  studioDataRecordDal,
  studioQuotationDal,
  studioTaskDal,
  studioTransactionDal,
  type TaskListFilters,
} from "@/server/db/dal/studio-ops";
import { newId } from "@/server/db/helpers/base-column";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { isDuplicateKeyError } from "@/server/db/helpers/mongo";
import type { StudioQuoteSettings } from "@/server/db/schema";
import { requireStudio } from "@/server/services/studio";
import { getLiveDeliveryForProject } from "@/server/services/studio-delivery";
import {
  hasPortalAccess,
  requirePortalProject,
} from "@/server/services/studio-portal";
import type {
  ClientRequestUpdate,
  DataRecordInput,
  PublicQuoteResponse,
  QuotationInput,
  QuotationStatus,
  QuoteSettingsInput,
  RequestCategory,
  RequestStatus,
  TaskInput,
  TaskStatus,
  TransactionInput,
  TransactionKind,
} from "@/zod/schema/studio";

const newToken = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 24);

async function assertProject(studioId: string, projectId: string | null) {
  if (projectId && !(await studioProjectDal.get(studioId, projectId))) {
    throw new BadRequestError("That project doesn't exist any more.");
  }
}

async function assertMember(studioId: string, memberId: string | null) {
  if (memberId && !(await studioMemberDal.exists(studioId, memberId))) {
    throw new BadRequestError("Pick someone from your team.");
  }
}

// ---------------------------------------------------------------------------
// Finances
// ---------------------------------------------------------------------------

export async function createTransaction(
  userId: string,
  input: TransactionInput,
) {
  const studio = await requireStudio(userId);

  if (input.kind === "payout" && !input.memberId) {
    throw new BadRequestError("Pick who you paid.");
  }
  await assertProject(studio.id, input.projectId);
  await assertMember(studio.id, input.memberId);

  return studioTransactionDal.create(studio.id, {
    ...input,
    memberId: input.kind === "payout" ? input.memberId : null,
    category:
      input.kind === "expense" ? (input.category ?? "other") : input.category,
    date: dateKeyToDate(input.date),
  });
}

export async function deleteTransaction(userId: string, id: string) {
  const studio = await requireStudio(userId);
  const transaction = await studioTransactionDal.delete(studio.id, id);

  if (!transaction) throw new NotFoundError("Transaction not found.");
  return transaction;
}

export async function listTransactions(
  studioId: string,
  filters: { kind?: TransactionKind; projectId?: string } = {},
) {
  return studioTransactionDal.list(studioId, filters);
}

type MoneyTotals = { received: number; payouts: number; expenses: number };

function emptyTotals(): MoneyTotals {
  return { received: 0, payouts: 0, expenses: 0 };
}

export async function getFinanceOverview(studio: StudioRecord) {
  const [projects, sums] = await Promise.all([
    studioProjectDal.list(studio.id),
    studioTransactionDal.totalsByProject(studio.id),
  ]);

  const byProject = new Map<string | null, MoneyTotals>();
  const overall = emptyTotals();

  for (const row of sums) {
    const totals = byProject.get(row._id.projectId) ?? emptyTotals();
    const key =
      row._id.kind === "payment"
        ? "received"
        : row._id.kind === "payout"
          ? "payouts"
          : "expenses";
    totals[key] += row.total;
    overall[key] += row.total;
    byProject.set(row._id.projectId, totals);
  }

  const projectRows = projects.map((project) => {
    const totals = byProject.get(project.id) ?? emptyTotals();
    const total = projectGrandTotal(project);
    const balance = Math.max(0, total - totals.received);
    return {
      id: project.id,
      name: project.name,
      clientName: project.clientName,
      status: project.status,
      value: total,
      ...totals,
      balance,
      net: totals.received - totals.payouts - totals.expenses,
    };
  });

  const balanceDue = projectRows
    .filter((row) => row.status !== "archived")
    .reduce((sum, row) => sum + row.balance, 0);

  return {
    totals: {
      ...overall,
      balanceDue,
      net: overall.received - overall.payouts - overall.expenses,
    },
    projects: projectRows,
    /** Expenses/payouts not tied to any project (rent, software…). */
    company: byProject.get(null) ?? emptyTotals(),
  };
}

export async function getProjectFinance(studioId: string, projectId: string) {
  const transactions = await studioTransactionDal.list(studioId, {
    projectId,
  });
  const totals = emptyTotals();

  for (const transaction of transactions) {
    if (transaction.kind === "payment") totals.received += transaction.amount;
    else if (transaction.kind === "payout")
      totals.payouts += transaction.amount;
    else totals.expenses += transaction.amount;
  }

  return { transactions, totals };
}

/** Money received and spent within `[from, to)` for the dashboard. */
export async function getFinanceForRange(
  studioId: string,
  fromKey: string,
  toKey: string,
) {
  const rows = await studioTransactionDal.listBetween(
    studioId,
    dateKeyToDate(fromKey),
    dateKeyToDate(toKey),
  );
  const totals = emptyTotals();

  for (const row of rows) {
    if (row.kind === "payment") totals.received += row.amount;
    else if (row.kind === "payout") totals.payouts += row.amount;
    else totals.expenses += row.amount;
  }

  return totals;
}

// ---------------------------------------------------------------------------
// Quotations
// ---------------------------------------------------------------------------

export function getQuoteSettings(studio: StudioRecord): StudioQuoteSettings {
  return studio.quoteSettings ?? DEFAULT_QUOTE_SETTINGS;
}

export async function updateQuoteSettings(
  userId: string,
  input: QuoteSettingsInput,
) {
  const studio = await requireStudio(userId);
  const quoteSettings: StudioQuoteSettings = {
    ...input,
    rateCard: input.rateCard.map((item) => ({ id: newId(), ...item })),
  };

  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { quoteSettings, updatedAt: new Date() } },
  );
}

function toQuotationFields(input: QuotationInput) {
  return {
    ...input,
    eventDate: input.eventDate ? dateKeyToDate(input.eventDate) : null,
    validUntil: dateKeyToDate(input.validUntil),
    items: input.items.map((item) => ({ id: newId(), ...item })),
  };
}

export async function listQuotations(
  studioId: string,
  status?: QuotationStatus,
) {
  return studioQuotationDal.list(studioId, status);
}

export async function getQuotation(userId: string, id: string) {
  const studio = await requireStudio(userId);
  return studioQuotationDal.get(studio.id, id);
}

export async function createQuotation(userId: string, input: QuotationInput) {
  const studio = await requireStudio(userId);

  if (input.enquiryId) {
    const enquiry = await studioEnquiryDal.get(studio.id, input.enquiryId);
    if (!enquiry) throw new BadRequestError("That enquiry doesn't exist.");
  }

  // Two quotes saved at the same instant can race for a number; retry.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await studioQuotationDal.create(studio.id, {
        ...toQuotationFields(input),
        number: await studioQuotationDal.nextNumber(studio.id),
        token: newToken(),
        projectId: null,
        status: "draft",
        clientMessage: null,
        respondedAt: null,
      });
    } catch (error) {
      if (!isDuplicateKeyError(error) || attempt === 2) throw error;
    }
  }

  throw new ConflictError("Couldn't number the quotation. Try again.");
}

export async function updateQuotation(
  userId: string,
  id: string,
  input: QuotationInput,
) {
  const studio = await requireStudio(userId);
  const quotation = await studioQuotationDal.update(
    studio.id,
    id,
    toQuotationFields(input),
  );

  if (!quotation) throw new NotFoundError("Quotation not found.");
  return quotation;
}

export async function setQuotationStatus(
  userId: string,
  id: string,
  status: QuotationStatus,
) {
  const studio = await requireStudio(userId);
  const quotation = await studioQuotationDal.update(studio.id, id, { status });

  if (!quotation) throw new NotFoundError("Quotation not found.");
  return quotation;
}

export async function deleteQuotation(userId: string, id: string) {
  const studio = await requireStudio(userId);
  const quotation = await studioQuotationDal.delete(studio.id, id);

  if (!quotation) throw new NotFoundError("Quotation not found.");
  return quotation;
}

/** Creates (or returns) the project for an accepted quotation. */
export async function convertQuotationToProject(userId: string, id: string) {
  const studio = await requireStudio(userId);
  const quotation = await studioQuotationDal.get(studio.id, id);

  if (!quotation) throw new NotFoundError("Quotation not found.");

  if (quotation.projectId) {
    const existing = await studioProjectDal.get(studio.id, quotation.projectId);
    if (existing) return existing;
  }

  const project = await studioProjectDal.create(studio.id, {
    name: quotation.title,
    type: quotation.shootType,
    clientName: quotation.clientName,
    clientPhone: quotation.clientPhone,
    clientEmail: quotation.clientEmail,
    status: "active",
    contractStatus: quotation.status === "accepted" ? "accepted" : "pending",
    totalValue: quotationTotals(quotation).total,
    notes: quotation.items
      .map((item) => `${item.quantity} × ${item.description}`)
      .join("\n"),
    enquiryId: quotation.enquiryId,
    events: quotation.eventDate
      ? [
          {
            id: newId(),
            name: "Main event",
            date: quotation.eventDate,
            startTime: null,
            endTime: null,
            venue: quotation.venue,
            crewNeeded: 1,
            crew: [],
          },
        ]
      : [],
  });

  await studioQuotationDal.update(studio.id, quotation.id, {
    projectId: project.id,
  });

  if (quotation.enquiryId) {
    await studioEnquiryDal.update(studio.id, quotation.enquiryId, {
      status: "booked",
      projectId: project.id,
    });
  }

  return project;
}

export async function getPublicQuotation(token: string) {
  const quotation = await studioQuotationDal.getByToken(token);

  // Drafts aren't shared yet; treat them like a bad link.
  if (!quotation || quotation.status === "draft") return null;

  const studio = await collections.studio.findOne(
    { _id: quotation.studioId },
    { projection: { name: 1, phone: 1, city: 1 } },
  );

  return {
    quotation: toPublicQuotation(quotation),
    studio: {
      name: studio?.name ?? "Your photographer",
      phone: studio?.phone ?? null,
      city: studio?.city ?? null,
    },
  };
}

/** Strips internal ids before the quote reaches the client page. */
function toPublicQuotation(quotation: StudioQuotationRecord) {
  const { studioId: _s, enquiryId: _e, projectId: _p, ...rest } = quotation;
  return rest;
}

export async function respondToQuotation(
  token: string,
  response: PublicQuoteResponse,
) {
  const quotation = await studioQuotationDal.getByToken(token);

  if (!quotation || quotation.status === "draft") {
    throw new NotFoundError("This quotation link isn't valid.");
  }
  if (
    response.action === "accept" &&
    dateToKey(quotation.validUntil) < todayKey()
  ) {
    throw new BadRequestError(
      "This quotation has expired. Ask for an updated one.",
    );
  }
  if (response.action === "changes" && !response.message) {
    throw new BadRequestError("Tell them what you'd like changed.");
  }

  const status: QuotationStatus =
    response.action === "accept"
      ? "accepted"
      : response.action === "decline"
        ? "declined"
        : "changes_requested";
  const updated = await studioQuotationDal.respond(
    token,
    status,
    response.message,
  );

  if (!updated) {
    throw new ConflictError("You've already responded to this quotation.");
  }
  return updated;
}

// ---------------------------------------------------------------------------
// Post production
// ---------------------------------------------------------------------------

function toTaskFields(input: TaskInput) {
  return {
    ...input,
    dueDate: input.dueDate ? dateKeyToDate(input.dueDate) : null,
    completedAt: input.status === "done" ? new Date() : null,
  };
}

export async function listTasks(studioId: string, filters: TaskListFilters) {
  return studioTaskDal.list(studioId, filters);
}

export async function createTask(userId: string, input: TaskInput) {
  const studio = await requireStudio(userId);
  await assertProject(studio.id, input.projectId);
  await assertMember(studio.id, input.assignedTo);
  return studioTaskDal.create(studio.id, toTaskFields(input));
}

export async function updateTask(userId: string, id: string, input: TaskInput) {
  const studio = await requireStudio(userId);
  await assertProject(studio.id, input.projectId);
  await assertMember(studio.id, input.assignedTo);
  const task = await studioTaskDal.update(studio.id, id, toTaskFields(input));

  if (!task) throw new NotFoundError("Task not found.");
  return task;
}

export async function setTaskStatus(
  userId: string,
  id: string,
  status: TaskStatus,
) {
  const studio = await requireStudio(userId);
  const task = await studioTaskDal.update(studio.id, id, {
    status,
    completedAt: status === "done" ? new Date() : null,
  });

  if (!task) throw new NotFoundError("Task not found.");
  return task;
}

export async function deleteTask(userId: string, id: string) {
  const studio = await requireStudio(userId);
  const task = await studioTaskDal.delete(studio.id, id);

  if (!task) throw new NotFoundError("Task not found.");
  return task;
}

// ---------------------------------------------------------------------------
// Client portal & requests
// ---------------------------------------------------------------------------

/** Open requests one project may hold, so a leaked link can't flood the inbox. */
const MAX_OPEN_REQUESTS_PER_PROJECT = 30;

export async function ensurePortalToken(userId: string, projectId: string) {
  const studio = await requireStudio(userId);
  const project = await studioProjectDal.get(studio.id, projectId);

  if (!project) throw new NotFoundError("Project not found.");
  if (project.portalToken) return project.portalToken;

  const token = newToken();
  await collections.studioProject.updateOne(
    { _id: projectId, studioId: studio.id },
    { $set: { portalToken: token } },
  );
  return token;
}

/**
 * Everything the client portal shows. Returns `{ kind: "pin" }` until the
 * right PIN is entered, and hides team, deliverables and the WhatsApp group
 * while a required contract signature is missing.
 */
export async function getPortal(token: string, accessCookie?: string) {
  const project = await collections.studioProject.findOne({
    portalToken: token,
  });

  if (!project) return null;

  if (!hasPortalAccess(project, token, accessCookie)) {
    const studio = await collections.studio.findOne(
      { _id: project.studioId },
      { projection: { name: 1 } },
    );
    return { kind: "pin" as const, studioName: studio?.name ?? "Your studio" };
  }

  const contractVisible = project.contractVisible !== false;
  const signature = project.contractSignature ?? null;
  const locked =
    contractVisible && project.contractRequireSignature === true && !signature;

  const [studio, tasks, requests, deliveryPage] = await Promise.all([
    collections.studio.findOne(
      { _id: project.studioId },
      { projection: { name: 1, phone: 1 } },
    ),
    studioTaskDal.list(project.studioId, { projectId: project._id }),
    studioClientRequestDal.list(project.studioId, { projectId: project._id }),
    getLiveDeliveryForProject(project._id),
  ]);

  const studioName = studio?.name ?? "Your studio";

  return {
    kind: "ok" as const,
    locked,
    deliveryPage: locked ? null : deliveryPage,
    studio: {
      name: studioName,
      phone: studio?.phone ?? null,
    },
    contract: contractVisible
      ? {
          sections: standardContractSections({
            studioName,
            clientName: project.clientName,
          }),
          terms: signature ? signature.terms : (project.contractTerms ?? null),
          requireSignature: project.contractRequireSignature === true,
          signature: signature
            ? { name: signature.name, signedAt: signature.signedAt }
            : null,
        }
      : null,
    project: {
      name: project.name,
      clientName: project.clientName,
      type: project.type,
      whatsappGroupUrl: locked ? null : (project.whatsappGroupUrl ?? null),
      team: locked
        ? []
        : (project.clientTeam ?? []).map(({ name, role }) => ({
            name,
            role,
          })),
      payments:
        project.paymentsVisible !== false && projectGrandTotal(project) > 0
          ? await getPortalPayments(project)
          : null,
      quote:
        project.quoteDocument && project.quoteVisible !== false
          ? {
              url: project.quoteDocument.url,
              kind: project.quoteDocument.kind,
              fileName: project.quoteDocument.fileName,
            }
          : null,
      events: project.events.map((event) => ({
        id: event.id,
        name: event.name,
        dateKey: dateToKey(event.date),
        startTime: event.startTime,
        venue: event.venue,
      })),
    },
    deliverables: (locked ? [] : tasks).map((task) => ({
      id: task.id,
      title: task.title,
      type: task.type,
      status: task.status,
      dueDate: task.dueDate,
    })),
    requests: requests.map((request) => ({
      id: request.id,
      category: request.category,
      message: request.message,
      status: request.status,
      createdAt: request.createdAt,
    })),
  };
}

async function getPortalPayments(project: {
  _id: string;
  studioId: string;
  totalValue: number | null;
  taxPercent?: number;
  paymentSplits?: { label: string; amount: number; dueDate: string | null }[];
}) {
  const { totals } = await getProjectFinance(project.studioId, project._id);
  const total = projectGrandTotal(project);
  return {
    total,
    taxPercent: project.taxPercent ?? 0,
    received: totals.received,
    balance: Math.max(0, total - totals.received),
    splits: allocateSplits(
      project.paymentSplits ?? [],
      totals.received,
      todayKey(),
    ).map(({ label, amount, dueDate, status }) => ({
      label,
      amount,
      dueDate,
      status,
    })),
  };
}

export async function createPortalRequest(
  token: string,
  input: { category: RequestCategory; message: string },
  accessCookie?: string,
) {
  const project = await requirePortalProject(token, accessCookie);

  const open = await studioClientRequestDal.countOpenForProject(
    project.studioId,
    project._id,
  );
  if (open >= MAX_OPEN_REQUESTS_PER_PROJECT) {
    throw new BadRequestError(
      "You have a lot of open requests already. Your studio will get back to you soon.",
    );
  }

  return studioClientRequestDal.create(project.studioId, {
    projectId: project._id,
    ...input,
    origin: "client",
    status: "open",
    assignedTo: null,
    remark: null,
    resolvedAt: null,
  });
}

export async function createStudioRequest(
  userId: string,
  input: { projectId: string; category: RequestCategory; message: string },
) {
  const studio = await requireStudio(userId);
  await assertProject(studio.id, input.projectId);

  return studioClientRequestDal.create(studio.id, {
    ...input,
    origin: "studio",
    status: "open",
    assignedTo: null,
    remark: null,
    resolvedAt: null,
  });
}

export async function listClientRequests(
  studioId: string,
  filters: { status?: RequestStatus; category?: RequestCategory },
) {
  return studioClientRequestDal.list(studioId, filters);
}

export async function updateClientRequest(
  userId: string,
  id: string,
  update: ClientRequestUpdate,
) {
  const studio = await requireStudio(userId);
  if (update.assignedTo !== undefined) {
    await assertMember(studio.id, update.assignedTo);
  }

  const data: Parameters<typeof studioClientRequestDal.update>[2] = {};
  if (update.assignedTo !== undefined) data.assignedTo = update.assignedTo;
  if (update.remark !== undefined) data.remark = update.remark;
  if (update.status !== undefined) {
    data.status = update.status;
    data.resolvedAt = update.status === "done" ? new Date() : null;
  }

  const request = await studioClientRequestDal.update(studio.id, id, data);

  if (!request) throw new NotFoundError("Request not found.");
  return request;
}

export async function deleteClientRequest(userId: string, id: string) {
  const studio = await requireStudio(userId);
  const request = await studioClientRequestDal.delete(studio.id, id);

  if (!request) throw new NotFoundError("Request not found.");
  return request;
}

// ---------------------------------------------------------------------------
// Data backup
// ---------------------------------------------------------------------------

export async function getDataOverview(studio: StudioRecord) {
  const [projects, records, members] = await Promise.all([
    studioProjectDal.list(studio.id),
    studioDataRecordDal.list(studio.id),
    studioMemberDal.list(studio.id),
  ]);
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const recordByKey = new Map(
    records.map((r) => [`${r.projectId}:${r.eventId}:${r.memberId}`, r]),
  );
  const today = todayKey();

  const rows = projects
    .filter((project) => project.status !== "archived")
    .map((project) => {
      // Only events that have happened (or are today) have data to track.
      const events = project.events
        .filter((event) => dateToKey(event.date) <= today)
        .map((event) => ({
          id: event.id,
          name: event.name,
          dateKey: dateToKey(event.date),
          crew: event.crew.map((crew) => {
            const record = recordByKey.get(
              `${project.id}:${event.id}:${crew.memberId}`,
            );
            return {
              memberId: crew.memberId,
              memberName: memberName.get(crew.memberId) ?? "Removed",
              role: crew.role,
              status: record?.status ?? "pending",
              primaryLocation: record?.primaryLocation ?? null,
              backupLocation: record?.backupLocation ?? null,
              notes: record?.notes ?? null,
            };
          }),
        }))
        .filter((event) => event.crew.length > 0);

      const slots = events.flatMap((event) => event.crew);
      return {
        id: project.id,
        name: project.name,
        type: project.type,
        events,
        total: slots.length,
        recorded: slots.filter((slot) => slot.status !== "pending").length,
        backedUp: slots.filter((slot) => slot.status === "backed_up").length,
      };
    })
    .filter((project) => project.total > 0);

  return {
    projects: rows,
    total: rows.reduce((sum, row) => sum + row.total, 0),
    recorded: rows.reduce((sum, row) => sum + row.recorded, 0),
    backedUp: rows.reduce((sum, row) => sum + row.backedUp, 0),
  };
}

export async function saveDataRecord(userId: string, input: DataRecordInput) {
  const studio = await requireStudio(userId);
  const project = await studioProjectDal.get(studio.id, input.projectId);
  const event = project?.events.find((e) => e.id === input.eventId);

  if (!event?.crew.some((crew) => crew.memberId === input.memberId)) {
    throw new BadRequestError("That person isn't on this event's crew.");
  }

  const { projectId, eventId, memberId, ...data } = input;
  await studioDataRecordDal.upsert(
    studio.id,
    { projectId, eventId, memberId },
    data,
  );
}
