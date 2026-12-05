import type { Filter } from "mongodb";
import { collections } from "@/server/db";
import { newId, timestampFields } from "@/server/db/helpers/base-column";
import {
  escapeRegex,
  type RecordOf,
  textSortCollation,
  toRecord,
  toRecordOrNull,
} from "@/server/db/helpers/mongo";
import type {
  StudioDoc,
  StudioEnquiryDoc,
  StudioFollowUp,
  StudioMemberDoc,
  StudioProjectDoc,
  StudioProjectEvent,
} from "@/server/db/schema";
import type {
  EnquirySource,
  EnquiryStatus,
  ProjectStatus,
} from "@/zod/schema/studio";

export type StudioRecord = RecordOf<StudioDoc>;
export type StudioMemberRecord = RecordOf<StudioMemberDoc>;
export type StudioEnquiryRecord = RecordOf<StudioEnquiryDoc>;
export type StudioProjectRecord = RecordOf<StudioProjectDoc>;

type EditableFields<TDoc> = Omit<
  TDoc,
  "_id" | "studioId" | "createdAt" | "updatedAt"
>;

/** Default row cap for pickers; list pages pass an explicit `limit`. */
const DEFAULT_LIST_LIMIT = 500;

export type EnquiryListFilters = {
  q?: string;
  status?: EnquiryStatus;
  source?: EnquirySource;
  assignedTo?: string;
  limit?: number;
};

export type ProjectListFilters = {
  q?: string;
  status?: ProjectStatus;
  limit?: number;
};

function searchRegex(q: string | undefined) {
  const trimmed = q?.trim();
  return trimmed ? { $regex: escapeRegex(trimmed), $options: "i" } : null;
}

export const studioDal = {
  async getByOwner(ownerId: string) {
    return toRecordOrNull(await collections.studio.findOne({ ownerId }));
  },

  async create(data: Omit<StudioDoc, "_id" | "createdAt" | "updatedAt">) {
    const doc: StudioDoc = { _id: newId(), ...data, ...timestampFields() };
    await collections.studio.insertOne(doc);
    return toRecord(doc);
  },

  async update(
    id: string,
    data: Pick<StudioDoc, "name" | "kind" | "phone" | "city">,
  ) {
    return toRecordOrNull(
      await collections.studio.findOneAndUpdate(
        { _id: id },
        { $set: { ...data, updatedAt: new Date() } },
        { returnDocument: "after" },
      ),
    );
  },
};

export const studioMemberDal = {
  async list(studioId: string) {
    const rows = await collections.studioMember
      .find({ studioId })
      .collation(textSortCollation)
      .sort({ isOwner: -1, name: 1 })
      .toArray();
    return rows.map(toRecord);
  },

  async getMany(studioId: string, ids: string[]) {
    const rows = await collections.studioMember
      .find({ studioId, _id: { $in: ids } })
      .toArray();
    return rows.map(toRecord);
  },

  async exists(studioId: string, id: string) {
    return (
      (await collections.studioMember.countDocuments({
        studioId,
        _id: id,
      })) > 0
    );
  },

  async create(studioId: string, data: EditableFields<StudioMemberDoc>) {
    const doc: StudioMemberDoc = {
      _id: newId(),
      studioId,
      ...data,
      ...timestampFields(),
    };
    await collections.studioMember.insertOne(doc);
    return toRecord(doc);
  },

  async update(
    studioId: string,
    id: string,
    data: Omit<EditableFields<StudioMemberDoc>, "isOwner">,
  ) {
    return toRecordOrNull(
      await collections.studioMember.findOneAndUpdate(
        { _id: id, studioId },
        { $set: { ...data, updatedAt: new Date() } },
        { returnDocument: "after" },
      ),
    );
  },

  /** Deletes a non-owner member and clears every reference to them. */
  async delete(studioId: string, id: string) {
    const deleted = await collections.studioMember.findOneAndDelete({
      _id: id,
      studioId,
      isOwner: false,
    });

    if (!deleted) return null;

    await collections.studioEnquiry.updateMany(
      { studioId, assignedTo: id },
      { $set: { assignedTo: null } },
    );
    await collections.studioProject.updateMany(
      { studioId, "events.crew.memberId": id },
      { $pull: { "events.$[].crew": { memberId: id } } },
    );

    return toRecord(deleted);
  },
};

export const studioEnquiryDal = {
  async list(studioId: string, filters: EnquiryListFilters = {}) {
    const query: Filter<StudioEnquiryDoc> = { studioId };
    const regex = searchRegex(filters.q);

    if (regex) {
      query.$or = [
        { name: regex },
        { contact: regex },
        { email: regex },
        { venue: regex },
        { notes: regex },
      ];
    }
    if (filters.status) query.status = filters.status;
    if (filters.source) query.source = filters.source;
    if (filters.assignedTo) {
      query.assignedTo =
        filters.assignedTo === "unassigned" ? null : filters.assignedTo;
    }

    const rows = await collections.studioEnquiry
      .find(query)
      .sort({ receivedAt: -1, createdAt: -1 })
      .limit(filters.limit ?? DEFAULT_LIST_LIMIT)
      .toArray();
    return rows.map(toRecord);
  },

  async countByStatus(studioId: string) {
    const rows = await collections.studioEnquiry
      .aggregate<{ _id: EnquiryStatus; count: number }>([
        { $match: { studioId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray();
    return Object.fromEntries(
      rows.map((row) => [row._id, row.count]),
    ) as Partial<Record<EnquiryStatus, number>>;
  },

  async listReceivedBetween(studioId: string, from: Date, to: Date) {
    const rows = await collections.studioEnquiry
      .find({ studioId, receivedAt: { $gte: from, $lt: to } })
      .toArray();
    return rows.map(toRecord);
  },

  async listOpen(studioId: string) {
    const rows = await collections.studioEnquiry
      .find({
        studioId,
        status: { $in: ["new", "proposal_sent", "following_up"] },
      })
      // Newest first, and generous: capping oldest-first at 100 hid the
      // follow-ups of every newer lead from the dashboard.
      .sort({ receivedAt: -1 })
      .limit(2000)
      .toArray();
    return rows.map(toRecord);
  },

  async get(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioEnquiry.findOne({ _id: id, studioId }),
    );
  },

  async create(studioId: string, data: EditableFields<StudioEnquiryDoc>) {
    const doc: StudioEnquiryDoc = {
      _id: newId(),
      studioId,
      ...data,
      ...timestampFields(),
    };
    await collections.studioEnquiry.insertOne(doc);
    return toRecord(doc);
  },

  async update(
    studioId: string,
    id: string,
    data: Partial<EditableFields<StudioEnquiryDoc>>,
  ) {
    return toRecordOrNull(
      await collections.studioEnquiry.findOneAndUpdate(
        { _id: id, studioId },
        { $set: { ...data, updatedAt: new Date() } },
        { returnDocument: "after" },
      ),
    );
  },

  async delete(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioEnquiry.findOneAndDelete({ _id: id, studioId }),
    );
  },

  async addFollowUp(studioId: string, id: string, followUp: StudioFollowUp) {
    return toRecordOrNull(
      await collections.studioEnquiry.findOneAndUpdate(
        { _id: id, studioId },
        {
          $push: { followUps: followUp },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after" },
      ),
    );
  },

  /** Updates one follow-up in place; null when either doesn't exist. */
  async updateFollowUp(
    studioId: string,
    id: string,
    followUpId: string,
    data: Partial<Omit<StudioFollowUp, "id" | "createdAt">>,
  ) {
    const set: Record<string, unknown> = { updatedAt: new Date() };
    for (const [key, value] of Object.entries(data)) {
      set[`followUps.$.${key}`] = value;
    }
    return toRecordOrNull(
      await collections.studioEnquiry.findOneAndUpdate(
        { _id: id, studioId, "followUps.id": followUpId },
        { $set: set },
        { returnDocument: "after" },
      ),
    );
  },

  async removeFollowUp(studioId: string, id: string, followUpId: string) {
    return toRecordOrNull(
      await collections.studioEnquiry.findOneAndUpdate(
        { _id: id, studioId, "followUps.id": followUpId },
        {
          $pull: { followUps: { id: followUpId } },
          $set: { updatedAt: new Date() },
        },
        { returnDocument: "after" },
      ),
    );
  },

  /** Drops follow-ups still to do, e.g. once the lead is booked or lost. */
  async clearScheduledFollowUps(studioId: string, id: string) {
    await collections.studioEnquiry.updateOne(
      { _id: id, studioId },
      { $pull: { followUps: { status: "scheduled" } } },
    );
  },

  /**
   * Enquiries with a follow-up due in [from, to), plus every enquiry that
   * still has a scheduled follow-up before `overdueBefore`.
   */
  async listForFollowUps(
    studioId: string,
    from: Date,
    to: Date,
    overdueBefore: Date,
  ) {
    const rows = await collections.studioEnquiry
      .find({
        studioId,
        $or: [
          { followUps: { $elemMatch: { dueAt: { $gte: from, $lt: to } } } },
          {
            followUps: {
              $elemMatch: {
                status: "scheduled",
                dueAt: { $lt: overdueBefore },
              },
            },
          },
        ],
      })
      .limit(1000)
      .toArray();
    return rows.map(toRecord);
  },
};

export const studioProjectDal = {
  async list(studioId: string, filters: ProjectListFilters = {}) {
    const query: Filter<StudioProjectDoc> = { studioId };
    const regex = searchRegex(filters.q);

    if (regex) {
      query.$or = [{ name: regex }, { clientName: regex }];
    }
    if (filters.status) query.status = filters.status;

    const rows = await collections.studioProject
      .find(query)
      .sort({ createdAt: -1 })
      .limit(filters.limit ?? DEFAULT_LIST_LIMIT)
      .toArray();
    return rows.map(toRecord);
  },

  /** Every project, uncapped: for totals that must include all of them. */
  async listAll(studioId: string) {
    const rows = await collections.studioProject.find({ studioId }).toArray();
    return rows.map(toRecord);
  },

  async countByStatus(studioId: string) {
    const rows = await collections.studioProject
      .aggregate<{ _id: ProjectStatus; count: number }>([
        { $match: { studioId } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray();
    return Object.fromEntries(
      rows.map((row) => [row._id, row.count]),
    ) as Partial<Record<ProjectStatus, number>>;
  },

  /** Non-archived projects with at least one event in `[from, to)`. */
  async listWithEventsBetween(studioId: string, from: Date, to: Date) {
    const rows = await collections.studioProject
      .find({
        studioId,
        status: { $ne: "archived" },
        events: { $elemMatch: { date: { $gte: from, $lt: to } } },
      })
      .toArray();
    return rows.map(toRecord);
  },

  async listCreatedBetween(studioId: string, from: Date, to: Date) {
    const rows = await collections.studioProject
      .find({ studioId, createdAt: { $gte: from, $lt: to } })
      .toArray();
    return rows.map(toRecord);
  },

  async get(studioId: string, id: string) {
    return toRecordOrNull(
      await collections.studioProject.findOne({ _id: id, studioId }),
    );
  },

  /** `id` lets a caller reserve the project's id before creating it. */
  async create(
    studioId: string,
    data: EditableFields<StudioProjectDoc>,
    id: string = newId(),
  ) {
    const doc: StudioProjectDoc = {
      _id: id,
      studioId,
      ...data,
      ...timestampFields(),
    };
    await collections.studioProject.insertOne(doc);
    return toRecord(doc);
  },

  async update(
    studioId: string,
    id: string,
    data: Partial<Omit<EditableFields<StudioProjectDoc>, "events">>,
  ) {
    return toRecordOrNull(
      await collections.studioProject.findOneAndUpdate(
        { _id: id, studioId },
        { $set: { ...data, updatedAt: new Date() } },
        { returnDocument: "after" },
      ),
    );
  },

  async delete(studioId: string, id: string) {
    const deleted = await collections.studioProject.findOneAndDelete({
      _id: id,
      studioId,
    });

    if (deleted?.enquiryId) {
      await collections.studioEnquiry.updateOne(
        { _id: deleted.enquiryId, studioId },
        { $set: { projectId: null } },
      );
    }

    return toRecordOrNull(deleted);
  },

  async addEvent(
    studioId: string,
    projectId: string,
    event: StudioProjectEvent,
  ) {
    const result = await collections.studioProject.updateOne(
      { _id: projectId, studioId },
      {
        $push: { events: { $each: [event], $sort: { date: 1, startTime: 1 } } },
        $set: { updatedAt: new Date() },
      },
    );
    return result.matchedCount > 0;
  },

  async updateEvent(
    studioId: string,
    projectId: string,
    eventId: string,
    data: Partial<Omit<StudioProjectEvent, "id">>,
  ) {
    const set = Object.fromEntries(
      Object.entries(data).map(([key, value]) => [`events.$.${key}`, value]),
    );
    const result = await collections.studioProject.updateOne(
      { _id: projectId, studioId, "events.id": eventId },
      { $set: { ...set, updatedAt: new Date() } },
    );

    if (result.matchedCount > 0 && "date" in data) {
      // Keep events in date order after a reschedule.
      await collections.studioProject.updateOne(
        { _id: projectId, studioId },
        { $push: { events: { $each: [], $sort: { date: 1, startTime: 1 } } } },
      );
    }

    return result.matchedCount > 0;
  },

  async deleteEvent(studioId: string, projectId: string, eventId: string) {
    const result = await collections.studioProject.updateOne(
      { _id: projectId, studioId },
      { $pull: { events: { id: eventId } }, $set: { updatedAt: new Date() } },
    );
    return result.modifiedCount > 0;
  },
};
