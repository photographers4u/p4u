import { collections, type DBClient } from "@/server/db";
import {
  primaryKeyFields,
  timestampFields,
} from "@/server/db/helpers/base-column";
import { type RecordOf, toRecord } from "@/server/db/helpers/mongo";
import type { NotificationDoc } from "@/server/db/schema";
import { queuePush } from "@/server/notify/push";
import type { CreateNotificationInput } from "@/zod/schema/notification";

export type NotificationRecord = RecordOf<NotificationDoc>;

const NOTIFICATION_LIST_LIMIT = 30;

export const notificationDal = {
  async create(
    input: CreateNotificationInput,
    session?: DBClient,
  ): Promise<NotificationRecord | null> {
    const doc: NotificationDoc = {
      ...primaryKeyFields(),
      ...timestampFields(),
      body: input.body ?? null,
      link: input.link ?? null,
      title: input.title,
      type: input.type,
      userId: input.userId,
      readAt: null,
    };

    await collections.notification.insertOne(doc, { session });

    // Every in-app notification also goes to the user's phone and browsers.
    queuePush(doc.userId, {
      title: doc.title,
      body: doc.body,
      link: doc.link,
      type: doc.type,
      notificationId: doc._id,
    });

    return toRecord(doc);
  },

  /**
   * Writes one in-app notification per user in a single insert. Unlike
   * `create` it does not push: bulk senders push themselves, with bounded
   * concurrency, using the returned ids.
   */
  async createMany(
    userIds: readonly string[],
    input: Omit<CreateNotificationInput, "userId">,
  ): Promise<NotificationDoc[]> {
    if (userIds.length === 0) return [];
    const now = new Date();
    const docs = userIds.map(
      (userId): NotificationDoc => ({
        ...primaryKeyFields(),
        ...timestampFields(now),
        body: input.body ?? null,
        link: input.link ?? null,
        title: input.title,
        type: input.type,
        userId,
        readAt: null,
      }),
    );

    await collections.notification.insertMany(docs, { ordered: false });

    return docs;
  },

  async listByUserId(userId: string): Promise<NotificationRecord[]> {
    const docs = await collections.notification
      .find({ userId })
      .sort({ createdAt: -1 })
      .limit(NOTIFICATION_LIST_LIMIT)
      .toArray();

    return docs.map(toRecord);
  },

  async countUnreadByUserId(userId: string) {
    return collections.notification.countDocuments({ userId, readAt: null });
  },

  async markRead(id: string, userId: string) {
    // `updated_at` was not touched by the old `.set({ readAt })` either.
    const doc = await collections.notification.findOneAndUpdate(
      { _id: id, userId },
      { $set: { readAt: new Date() } },
      { returnDocument: "after" },
    );

    return doc ? toRecord(doc) : null;
  },

  async markAllRead(userId: string) {
    await collections.notification.updateMany(
      { userId, readAt: null },
      { $set: { readAt: new Date() } },
    );
  },
};
