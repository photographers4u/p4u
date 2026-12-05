import type { Filter } from "mongodb";
import { collections } from "@/server/db";
import { newId, timestampFields } from "@/server/db/helpers/base-column";
import {
  escapeRegex,
  type RecordOf,
  toRecord,
  toRecordOrNull,
} from "@/server/db/helpers/mongo";
import type {
  StudioClientRequestDoc,
  StudioDataRecordDoc,
  StudioQuotationDoc,
  StudioTaskDoc,
  StudioTransactionDoc,
} from "@/server/db/schema";
import type {
  QuotationStatus,
  RequestCategory,
  RequestStatus,
  TaskStatus,
  TaskType,
  TransactionKind,
} from "@/zod/schema/studio";

export type StudioTransactionRecord = RecordOf<StudioTransactionDoc>;
export type StudioQuotationRecord = RecordOf<StudioQuotationDoc>;
export type StudioTaskRecord = RecordOf<StudioTaskDoc>;
export type StudioClientRequestRecord = RecordOf<StudioClientRequestDoc>;
export type StudioDataRecordRecord = RecordOf<StudioDataRecordDoc>;

type NewDoc<TDoc> = Omit<TDoc, "_id" | "studioId" | "createdAt" | "updatedAt">;

async function insert<TDoc extends { _id: string }>(
  collection: {
    insertOne: (doc: TDoc) => Promise<unknown>;
  },
  doc: TDoc,
) {
  await collection.insertOne(doc);
  return toRecord(doc);
}

function newDoc<TData extends object>(studioId: string, data: TData) {
  return { _id: newId(), studioId, ...data, ...timestampFields() };
}

// ---------------------------------------------------------------------------

export const studioTransactionDal = {
  async list(
    studioId: string,
    filters: {
      kind?: TransactionKind;
      projectId?: string;
      limit?: number;
    } = {},
  ) {
    const query: Filter<StudioTransactionDoc> = { studioId };
    if (filters.kind) query.kind = filters.kind;
    if (filters.projectId) query.projectId = filters.projectId;

    const rows = await collections.studioTransaction
      .find(query)
      .sort({ date: -1, createdAt: -1 })
      .limit(filters.limit ?? 1000)
      .toArray();
    return rows.map(toRecord);
  },

  async listBetween(studioId: string, from: Date, to: Date) {
    const rows = await collections.studioTransaction
      .find({ studioId, date: { $gte: from, $lt: to } })
      .toArray();
    return rows.map(toRecord);
  },

  /** Sums per project and kind (projectId `null` = not tied to a project). */
  async totalsByProject(studioId: string) {
    return collections.studioTransaction
      .aggregate<{
        _id: { projectId: string | null; kind: TransactionKind };
        total: number;
      }>([
        { $match: { studioId } },
        {
          $group: {
            _id: { projectId: "$projectId", kind: "$kind" },
            total: { $sum: "$amount" },
          },
        },
      ])
      .toArray();
  },

  create(studioId: string, data: NewDoc<StudioTransactionDoc>) {
    return insert(
      collections.studioTransaction,
      newDoc(studioId, data) as StudioTransactionDoc,
    );
  },

  async delete(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioTransaction.findOneAndDelete({
        _id: id,
        studioId,
      }),
    );
  },

  /** Money already moved stays on the books, just no longer project-tied. */
  async detachProject(studioId: string, projectId: string) {
    await collections.studioTransaction.updateMany(
      { studioId, projectId },
      { $set: { projectId: null } },
    );
  },
};

// ---------------------------------------------------------------------------

export const studioQuotationDal = {
  async list(studioId: string, status?: QuotationStatus, limit = 500) {
    const query: Filter<StudioQuotationDoc> = { studioId };
    if (status) query.status = status;

    const rows = await collections.studioQuotation
      .find(query)
      .sort({ number: -1 })
      .limit(limit)
      .toArray();
    return rows.map(toRecord);
  },

  count(studioId: string) {
    return collections.studioQuotation.countDocuments({ studioId });
  },

  /** Every quote still waiting on the client, uncapped (for totals). */
  async listAwaiting(studioId: string) {
    const rows = await collections.studioQuotation
      .find({ studioId, status: { $in: ["sent", "changes_requested"] } })
      .toArray();
    return rows.map(toRecord);
  },

  /** Quotations raised from enquiries, newest first (lead lists). */
  async listForEnquiries(studioId: string, enquiryIds: string[]) {
    if (enquiryIds.length === 0) return [];
    const rows = await collections.studioQuotation
      .find({ studioId, enquiryId: { $in: enquiryIds } })
      .sort({ number: -1 })
      .toArray();
    return rows.map(toRecord);
  },

  async get(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioQuotation.findOne({ _id: id, studioId }),
    );
  },

  async getByToken(token: string) {
    return toRecordOrNull(await collections.studioQuotation.findOne({ token }));
  },

  /**
   * Next Q-number from an atomic per-studio counter. "Highest + 1" reissued a
   * deleted quote's number; the counter only ever goes up. Studios from
   * before the counter are seeded from their highest existing number.
   */
  async nextNumber(studioId: string): Promise<number> {
    return nextStudioCounter(studioId, "quotation", async () => {
      const last = await collections.studioQuotation.findOne(
        { studioId },
        { sort: { number: -1 }, projection: { number: 1 } },
      );
      return last?.number ?? 0;
    });
  },

  /** Marks older open revisions for an enquiry as replaced by `keepId`. */
  async supersedeOthers(studioId: string, enquiryId: string, keepId: string) {
    await collections.studioQuotation.updateMany(
      {
        studioId,
        enquiryId,
        _id: { $ne: keepId },
        status: { $in: ["draft", "sent", "changes_requested"] },
      },
      { $set: { status: "superseded", updatedAt: new Date() } },
    );
  },

  create(studioId: string, data: NewDoc<StudioQuotationDoc>) {
    return insert(
      collections.studioQuotation,
      newDoc(studioId, data) as StudioQuotationDoc,
    );
  },

  async update(
    studioId: string,
    id: string,
    data: Partial<NewDoc<StudioQuotationDoc>>,
  ) {
    return toRecordOrNull(
      await collections.studioQuotation.findOneAndUpdate(
        { _id: id, studioId },
        { $set: { ...data, updatedAt: new Date() } },
        { returnDocument: "after" },
      ),
    );
  },

  /** Public response; only applies while the quote is open for replies. */
  async respond(
    token: string,
    status: QuotationStatus,
    clientMessage: string | null,
  ) {
    return toRecordOrNull(
      await collections.studioQuotation.findOneAndUpdate(
        { token, status: { $in: ["sent", "changes_requested"] } },
        {
          $set: {
            status,
            clientMessage,
            respondedAt: new Date(),
            updatedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      ),
    );
  },

  async delete(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioQuotation.findOneAndDelete({ _id: id, studioId }),
    );
  },
};

/**
 * Increments `studio.counters[key]` and returns the new value. The first call
 * for a studio seeds the counter from `seed()` (the highest number in use).
 */
export async function nextStudioCounter(
  studioId: string,
  key: "quotation" | "invoice",
  seed: () => Promise<number>,
): Promise<number> {
  const path = `counters.${key}`;
  const bumped = await collections.studio.findOneAndUpdate(
    { _id: studioId, [path]: { $exists: true } },
    { $inc: { [path]: 1 } },
    { returnDocument: "after", projection: { counters: 1 } },
  );
  const value = bumped?.counters?.[key];
  if (typeof value === "number") return value;

  const start = await seed();
  // Only one concurrent seeder wins; everyone then increments.
  await collections.studio.updateOne(
    { _id: studioId, [path]: { $exists: false } },
    { $set: { [path]: start } },
  );
  const seeded = await collections.studio.findOneAndUpdate(
    { _id: studioId, [path]: { $exists: true } },
    { $inc: { [path]: 1 } },
    { returnDocument: "after", projection: { counters: 1 } },
  );
  const next = seeded?.counters?.[key];
  if (typeof next !== "number") throw new Error("Studio not found.");
  return next;
}

// ---------------------------------------------------------------------------

export type TaskListFilters = {
  q?: string;
  status?: TaskStatus;
  type?: TaskType;
  assignedTo?: string;
  projectId?: string;
};

export const studioTaskDal = {
  async list(studioId: string, filters: TaskListFilters = {}) {
    const query: Filter<StudioTaskDoc> = { studioId };
    const q = filters.q?.trim();

    if (q) query.title = { $regex: escapeRegex(q), $options: "i" };
    if (filters.status) query.status = filters.status;
    if (filters.type) query.type = filters.type;
    if (filters.projectId) query.projectId = filters.projectId;
    if (filters.assignedTo) {
      query.assignedTo =
        filters.assignedTo === "unassigned" ? null : filters.assignedTo;
    }

    const rows = await collections.studioTask
      .find(query)
      .sort({ createdAt: -1 })
      .limit(1000)
      .toArray();
    return rows.map(toRecord);
  },

  async get(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioTask.findOne({ _id: id, studioId }),
    );
  },

  create(studioId: string, data: NewDoc<StudioTaskDoc>) {
    return insert(
      collections.studioTask,
      newDoc(studioId, data) as StudioTaskDoc,
    );
  },

  async update(
    studioId: string,
    id: string,
    data: Partial<NewDoc<StudioTaskDoc>>,
  ) {
    return toRecordOrNull(
      await collections.studioTask.findOneAndUpdate(
        { _id: id, studioId },
        { $set: { ...data, updatedAt: new Date() } },
        { returnDocument: "after" },
      ),
    );
  },

  async delete(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioTask.findOneAndDelete({ _id: id, studioId }),
    );
  },

  async unassignMember(studioId: string, memberId: string) {
    await collections.studioTask.updateMany(
      { studioId, assignedTo: memberId },
      { $set: { assignedTo: null } },
    );
  },

  async detachProject(studioId: string, projectId: string) {
    await collections.studioTask.updateMany(
      { studioId, projectId },
      { $set: { projectId: null } },
    );
  },
};

// ---------------------------------------------------------------------------

export const studioClientRequestDal = {
  async list(
    studioId: string,
    filters: {
      status?: RequestStatus;
      category?: RequestCategory;
      projectId?: string;
    } = {},
  ) {
    const query: Filter<StudioClientRequestDoc> = { studioId };
    if (filters.status) query.status = filters.status;
    if (filters.category) query.category = filters.category;
    if (filters.projectId) query.projectId = filters.projectId;

    const rows = await collections.studioClientRequest
      .find(query)
      // Oldest unanswered first, so nothing waits forever.
      .sort(filters.status === "done" ? { resolvedAt: -1 } : { createdAt: 1 })
      .limit(500)
      .toArray();
    return rows.map(toRecord);
  },

  countOpenForProject(studioId: string, projectId: string) {
    return collections.studioClientRequest.countDocuments({
      studioId,
      projectId,
      status: "open",
    });
  },

  create(studioId: string, data: NewDoc<StudioClientRequestDoc>) {
    return insert(
      collections.studioClientRequest,
      newDoc(studioId, data) as StudioClientRequestDoc,
    );
  },

  async update(
    studioId: string,
    id: string,
    data: Partial<NewDoc<StudioClientRequestDoc>>,
  ) {
    return toRecordOrNull(
      await collections.studioClientRequest.findOneAndUpdate(
        { _id: id, studioId },
        { $set: { ...data, updatedAt: new Date() } },
        { returnDocument: "after" },
      ),
    );
  },

  async delete(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioClientRequest.findOneAndDelete({
        _id: id,
        studioId,
      }),
    );
  },

  async unassignMember(studioId: string, memberId: string) {
    await collections.studioClientRequest.updateMany(
      { studioId, assignedTo: memberId },
      { $set: { assignedTo: null } },
    );
  },

  async deleteByProject(studioId: string, projectId: string) {
    await collections.studioClientRequest.deleteMany({ studioId, projectId });
  },
};

// ---------------------------------------------------------------------------

export const studioDataRecordDal = {
  async list(studioId: string) {
    const rows = await collections.studioDataRecord
      .find({ studioId })
      .toArray();
    return rows.map(toRecord);
  },

  async upsert(
    studioId: string,
    key: { projectId: string; eventId: string; memberId: string },
    data: Pick<
      StudioDataRecordDoc,
      "status" | "primaryLocation" | "backupLocation" | "notes"
    >,
  ) {
    const now = new Date();
    await collections.studioDataRecord.updateOne(
      { studioId, ...key },
      {
        $set: { ...data, updatedAt: now },
        $setOnInsert: { _id: newId(), createdAt: now },
      },
      { upsert: true },
    );
  },

  async deleteByProject(studioId: string, projectId: string) {
    await collections.studioDataRecord.deleteMany({ studioId, projectId });
  },

  async deleteByMember(studioId: string, memberId: string) {
    await collections.studioDataRecord.deleteMany({ studioId, memberId });
  },
};
