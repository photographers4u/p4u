import "server-only";

import type { Filter } from "mongodb";
import { collections } from "@/server/db";
import { notificationController } from "@/server/db/controller/notification";
import {
  primaryKeyFields,
  timestampFields,
} from "@/server/db/helpers/base-column";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { type RecordOf, toRecord } from "@/server/db/helpers/mongo";
import type { AdminBroadcastDoc, UserDoc } from "@/server/db/schema";
import { isPushEnabled, pushToUser } from "@/server/notify/push";
import type { CreateAdminBroadcastData } from "@/zod/schema/admin-broadcast";

/**
 * Admin -> Notifications: an announcement to one user or to every user, sent
 * now or at a scheduled time. Recipients get an in-app notification (bell on
 * the website and in the app) and a push to their registered devices.
 */

/** Users read, notified and pushed per round when sending to everyone. */
const BATCH_SIZE = 500;
/** Users pushed to in parallel (each is one FCM call per device). */
const PUSH_CONCURRENCY = 20;
/** Due broadcasts one cron run sends; the rest wait for the next run. */
const MAX_PER_RUN = 10;

export type AdminBroadcastRecord = RecordOf<AdminBroadcastDoc>;

/**
 * Users a broadcast reaches: everyone except currently banned accounts
 * (a ban with a past `banExpires` has run out).
 */
function deliverableUsersFilter(now: Date): Filter<UserDoc> {
  return {
    $nor: [
      {
        banned: true,
        $or: [{ banExpires: null }, { banExpires: { $gt: now } }],
      },
    ],
  };
}

async function mapLimit<T>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<void>,
) {
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        await fn(items[next++]);
      }
    }),
  );
}

/** Notifies and pushes one batch of users; returns what it managed. */
async function deliverToUsers(
  broadcast: AdminBroadcastDoc,
  userIds: readonly string[],
) {
  const notifications = await notificationController.createMany(userIds, {
    type: "announcement",
    title: broadcast.title,
    body: broadcast.body,
    link: broadcast.link,
  });

  let pushed = 0;
  if (isPushEnabled() && notifications.length > 0) {
    // Most users have no device; only call FCM for those that do.
    const withDevices = new Set(
      await collections.userDevice.distinct("userId", {
        userId: { $in: [...userIds] },
      }),
    );
    await mapLimit(
      notifications.filter((doc) => withDevices.has(doc.userId)),
      PUSH_CONCURRENCY,
      async (doc) => {
        const { sent } = await pushToUser(doc.userId, {
          title: doc.title,
          body: doc.body,
          link: doc.link,
          type: doc.type,
          notificationId: doc._id,
        });
        pushed += sent;
      },
    );
  }

  return { notified: notifications.length, pushed };
}

/**
 * Sends a broadcast already in `sending`. Progress is saved after every batch,
 * so a crash leaves accurate counts and the status at `sending`: nothing
 * picks it up again, which is what stops a resend to everyone.
 */
async function deliverBroadcast(broadcast: AdminBroadcastDoc) {
  const now = new Date();
  const filter: Filter<UserDoc> =
    broadcast.audience.kind === "user"
      ? { _id: broadcast.audience.userId, ...deliverableUsersFilter(now) }
      : deliverableUsersFilter(now);

  try {
    const recipients = await collections.user.countDocuments(filter);
    await collections.adminBroadcast.updateOne(
      { _id: broadcast._id },
      { $set: { "counts.recipients": recipients, updatedAt: new Date() } },
    );

    const cursor = collections.user
      .find(filter, { projection: { _id: 1 } })
      .sort({ _id: 1 })
      .batchSize(BATCH_SIZE);
    let batch: string[] = [];
    const flush = async () => {
      if (batch.length === 0) return;
      const ids = batch;
      batch = [];
      const { notified, pushed } = await deliverToUsers(broadcast, ids);
      await collections.adminBroadcast.updateOne(
        { _id: broadcast._id },
        {
          $inc: { "counts.notified": notified, "counts.pushed": pushed },
          $set: { updatedAt: new Date() },
        },
      );
    };

    for await (const user of cursor) {
      batch.push(user._id);
      if (batch.length >= BATCH_SIZE) await flush();
    }
    await flush();

    await collections.adminBroadcast.updateOne(
      { _id: broadcast._id },
      { $set: { status: "sent", sentAt: new Date(), updatedAt: new Date() } },
    );
  } catch (error) {
    console.error(`[broadcast] ${broadcast._id} failed`, error);
    await collections.adminBroadcast
      .updateOne(
        { _id: broadcast._id },
        {
          $set: {
            status: "failed",
            error:
              error instanceof Error
                ? error.message.slice(0, 500)
                : "Sending failed",
            updatedAt: new Date(),
          },
        },
      )
      .catch((updateError) =>
        console.error("[broadcast] couldn't record failure", updateError),
      );
  }
}

export async function createAdminBroadcast(
  input: CreateAdminBroadcastData,
  createdBy: string,
) {
  if (input.audience.kind === "user") {
    const user = await collections.user.findOne(
      { _id: input.audience.userId },
      { projection: { _id: 1, banned: 1, banExpires: 1 } },
    );
    if (!user) throw new NotFoundError("That user no longer exists");
    const banned =
      user.banned === true &&
      (!user.banExpires || user.banExpires > new Date());
    if (banned) throw new BadRequestError("That user is banned");
  }

  const now = new Date();
  const doc: AdminBroadcastDoc = {
    ...primaryKeyFields(),
    ...timestampFields(now),
    title: input.title,
    body: input.body,
    link: input.link,
    audience:
      input.audience.kind === "user"
        ? { kind: "user", userId: input.audience.userId }
        : { kind: "all" },
    status: input.sendAt ? "scheduled" : "sending",
    sendAt: input.sendAt ? new Date(input.sendAt) : now,
    createdBy,
    counts: { recipients: 0, notified: 0, pushed: 0 },
    sentAt: null,
    error: null,
  };
  await collections.adminBroadcast.insertOne(doc);

  if (doc.status === "sending") {
    if (doc.audience.kind === "user") {
      // One user is quick: finish before answering so the admin sees "Sent".
      await deliverBroadcast(doc);
      const sent = await collections.adminBroadcast.findOne({ _id: doc._id });
      return toRecord(sent ?? doc);
    }
    // Everyone can take minutes: answer now, keep sending in the background.
    void deliverBroadcast(doc);
  }

  return toRecord(doc);
}

export async function listAdminBroadcasts({
  page,
  limit,
}: {
  page: number;
  limit: number;
}) {
  const [docs, total] = await Promise.all([
    collections.adminBroadcast
      .find({})
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
    collections.adminBroadcast.countDocuments({}),
  ]);

  const userIds = [
    ...new Set(
      docs.flatMap((doc) => [
        doc.createdBy,
        ...(doc.audience.kind === "user" ? [doc.audience.userId] : []),
      ]),
    ),
  ];
  const users = userIds.length
    ? await collections.user
        .find(
          { _id: { $in: userIds } },
          { projection: { _id: 1, name: 1, email: 1, phoneNumber: 1 } },
        )
        .toArray()
    : [];
  const byId = new Map(users.map((user) => [user._id, user]));
  const person = (id: string) => {
    const user = byId.get(id);
    return user
      ? {
          id,
          name: user.name,
          email: user.email,
          phoneNumber: user.phoneNumber ?? null,
        }
      : null;
  };

  return {
    broadcasts: docs.map((doc) => ({
      ...toRecord(doc),
      recipient:
        doc.audience.kind === "user" ? person(doc.audience.userId) : null,
      createdByName: person(doc.createdBy)?.name ?? null,
    })),
    total,
    page,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}

export type AdminBroadcastListItem = Awaited<
  ReturnType<typeof listAdminBroadcasts>
>["broadcasts"][number];

/** Users an "All users" broadcast would reach right now. */
export async function countBroadcastAudience() {
  return collections.user.countDocuments(deliverableUsersFilter(new Date()));
}

export async function cancelAdminBroadcast(id: string) {
  const cancelled = await collections.adminBroadcast.findOneAndUpdate(
    { _id: id, status: "scheduled" },
    { $set: { status: "cancelled", updatedAt: new Date() } },
    { returnDocument: "after" },
  );
  if (cancelled) return toRecord(cancelled);

  const existing = await collections.adminBroadcast.findOne(
    { _id: id },
    { projection: { status: 1 } },
  );
  if (!existing) throw new NotFoundError("Notification not found");
  throw new ConflictError(
    existing.status === "cancelled"
      ? "This notification was already cancelled"
      : "It has already gone out and can't be cancelled",
  );
}

/**
 * Cron job: sends every scheduled broadcast that is due. Each one is claimed
 * with an atomic `scheduled` -> `sending` update, so overlapping runs (or a
 * Cloud Scheduler retry) never send the same broadcast twice.
 */
export async function runDueBroadcasts() {
  let sent = 0;
  while (sent < MAX_PER_RUN) {
    const now = new Date();
    const claimed = await collections.adminBroadcast.findOneAndUpdate(
      { status: "scheduled", sendAt: { $lte: now } },
      { $set: { status: "sending", updatedAt: now } },
      { sort: { sendAt: 1 }, returnDocument: "after" },
    );
    if (!claimed) break;
    await deliverBroadcast(claimed);
    sent += 1;
  }
  return { sent };
}
