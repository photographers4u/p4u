import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { collections } from "@/server/db";
import { ConflictError } from "@/server/db/helpers/errors";
import type { UserDoc } from "@/server/db/schema";
import { type PushMessage, pushTransport } from "@/server/notify/push";
import {
  cancelAdminBroadcast,
  createAdminBroadcast,
  runDueBroadcasts,
} from "@/server/services/admin-broadcast";
import {
  type CreateAdminBroadcastInput,
  createAdminBroadcastSchema,
} from "@/zod/schema/admin-broadcast";

const ADMIN_ID = crypto.randomUUID();
const HOUR = 60 * 60 * 1000;

const realSend = pushTransport.send;
let pushes: { token: string; message: PushMessage }[] = [];

function makeUser(overrides: Partial<UserDoc> = {}): UserDoc {
  const id = crypto.randomUUID();
  const now = new Date();
  return {
    _id: id,
    name: `User ${id.slice(0, 6)}`,
    email: `${id}@example.com`,
    emailVerified: true,
    role: "user",
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

async function addUsers(...users: UserDoc[]) {
  await collections.user.insertMany(users);
  return users;
}

async function addDevice(userId: string, token = crypto.randomUUID()) {
  const now = new Date();
  await collections.userDevice.insertOne({
    _id: crypto.randomUUID(),
    userId,
    token,
    platform: "android",
    appVersion: null,
    lastSeenAt: now,
    createdAt: now,
    updatedAt: now,
  });
  return token;
}

function input(overrides: Partial<CreateAdminBroadcastInput> = {}) {
  return createAdminBroadcastSchema.parse({
    title: "Contact Sheet is live",
    body: "Let clients pick their favourite photos.",
    link: "/studio/contact-sheets",
    audience: { kind: "all" },
    ...overrides,
  });
}

/** Moves a scheduled broadcast's time into the past, as if it were due. */
async function makeDue(id: string) {
  await collections.adminBroadcast.updateOne(
    { _id: id },
    { $set: { sendAt: new Date(Date.now() - 1000) } },
  );
}

beforeEach(async () => {
  await Promise.all([
    collections.user.deleteMany({}),
    collections.userDevice.deleteMany({}),
    collections.notification.deleteMany({}),
    collections.adminBroadcast.deleteMany({}),
  ]);
  pushes = [];
  pushTransport.send = async (token, message) => {
    pushes.push({ token, message });
    return "ok";
  };
});

afterEach(() => {
  pushTransport.send = realSend;
});

describe("createAdminBroadcast", () => {
  it("sends now to one user: in-app notification and push", async () => {
    const [target, other] = await addUsers(makeUser(), makeUser());
    const token = await addDevice(target._id);

    const broadcast = await createAdminBroadcast(
      input({ audience: { kind: "user", userId: target._id } }),
      ADMIN_ID,
    );

    expect(broadcast.status).toBe("sent");
    expect(broadcast.counts).toEqual({ recipients: 1, notified: 1, pushed: 1 });
    expect(broadcast.sentAt).toBeInstanceOf(Date);

    const rows = await collections.notification.find({}).toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      userId: target._id,
      type: "announcement",
      title: "Contact Sheet is live",
      body: "Let clients pick their favourite photos.",
      link: "/studio/contact-sheets",
      readAt: null,
    });
    expect(rows.some((row) => row.userId === other._id)).toBe(false);

    expect(pushes).toHaveLength(1);
    expect(pushes[0]).toMatchObject({
      token,
      message: { type: "announcement", notificationId: rows[0]._id },
    });
  });

  it("schedules without sending until due", async () => {
    const [user] = await addUsers(makeUser());
    const broadcast = await createAdminBroadcast(
      input({
        audience: { kind: "user", userId: user._id },
        sendAt: new Date(Date.now() + HOUR).toISOString(),
      }),
      ADMIN_ID,
    );
    expect(broadcast.status).toBe("scheduled");

    expect(await runDueBroadcasts()).toEqual({ sent: 0 });
    expect(await collections.notification.countDocuments()).toBe(0);

    await makeDue(broadcast.id);
    expect(await runDueBroadcasts()).toEqual({ sent: 1 });

    const stored = await collections.adminBroadcast.findOne({
      _id: broadcast.id,
    });
    expect(stored?.status).toBe("sent");
    expect(stored?.counts.notified).toBe(1);
    expect(
      await collections.notification.countDocuments({ userId: user._id }),
    ).toBe(1);

    // Already sent: a later run doesn't send it again.
    expect(await runDueBroadcasts()).toEqual({ sent: 0 });
    expect(await collections.notification.countDocuments()).toBe(1);
  });
});

describe("cancelAdminBroadcast", () => {
  it("stops a scheduled broadcast from going out", async () => {
    await addUsers(makeUser(), makeUser());
    const broadcast = await createAdminBroadcast(
      input({ sendAt: new Date(Date.now() + HOUR).toISOString() }),
      ADMIN_ID,
    );

    const cancelled = await cancelAdminBroadcast(broadcast.id);
    expect(cancelled.status).toBe("cancelled");

    await makeDue(broadcast.id);
    expect(await runDueBroadcasts()).toEqual({ sent: 0 });
    expect(await collections.notification.countDocuments()).toBe(0);
    expect(pushes).toHaveLength(0);

    await expect(cancelAdminBroadcast(broadcast.id)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });
});

describe("runDueBroadcasts", () => {
  it("never double-sends when two runs overlap", async () => {
    const users = await addUsers(
      ...Array.from({ length: 30 }, () => makeUser()),
    );
    const broadcast = await createAdminBroadcast(
      input({ sendAt: new Date(Date.now() + HOUR).toISOString() }),
      ADMIN_ID,
    );
    await makeDue(broadcast.id);

    const results = await Promise.all([runDueBroadcasts(), runDueBroadcasts()]);

    expect(results.reduce((sum, result) => sum + result.sent, 0)).toBe(1);
    expect(await collections.notification.countDocuments()).toBe(users.length);
    const perUser = await collections.notification
      .aggregate<{ count: number }>([
        { $group: { _id: "$userId", count: { $sum: 1 } } },
      ])
      .toArray();
    expect(perUser.every((row) => row.count === 1)).toBe(true);
  });

  it("sends to all users in batches and skips banned ones", async () => {
    const active = Array.from({ length: 1001 }, () => makeUser());
    const banned = makeUser({ banned: true, banExpires: null });
    const tempBanned = makeUser({
      banned: true,
      banExpires: new Date(Date.now() + HOUR),
    });
    const banOver = makeUser({
      banned: true,
      banExpires: new Date(Date.now() - HOUR),
    });
    await addUsers(...active, banned, tempBanned, banOver);
    await addDevice(active[0]._id);
    await addDevice(banned._id);

    const broadcast = await createAdminBroadcast(
      input({ sendAt: new Date(Date.now() + HOUR).toISOString() }),
      ADMIN_ID,
    );
    await makeDue(broadcast.id);
    expect(await runDueBroadcasts()).toEqual({ sent: 1 });

    const stored = await collections.adminBroadcast.findOne({
      _id: broadcast.id,
    });
    expect(stored?.status).toBe("sent");
    expect(stored?.counts).toEqual({
      recipients: 1002,
      notified: 1002,
      pushed: 1,
    });

    const notifiedIds = new Set(
      await collections.notification.distinct("userId"),
    );
    expect(notifiedIds.size).toBe(1002);
    expect(notifiedIds.has(banOver._id)).toBe(true);
    expect(notifiedIds.has(banned._id)).toBe(false);
    expect(notifiedIds.has(tempBanned._id)).toBe(false);
    expect(pushes).toHaveLength(1);
  });
});

describe("createAdminBroadcastSchema", () => {
  const base = {
    title: "Hi",
    body: "Hello",
    audience: { kind: "all" as const },
  };

  it("rejects past and far-future schedules", () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    const tooFar = new Date(Date.now() + 61 * 24 * HOUR).toISOString();
    expect(
      createAdminBroadcastSchema.safeParse({ ...base, sendAt: past }).success,
    ).toBe(false);
    expect(
      createAdminBroadcastSchema.safeParse({ ...base, sendAt: tooFar }).success,
    ).toBe(false);
  });

  it("accepts site paths and https links only", () => {
    const ok = (link: string) =>
      createAdminBroadcastSchema.safeParse({ ...base, link }).success;
    expect(ok("/studio")).toBe(true);
    expect(ok("https://photographers4u.com/blog")).toBe(true);
    expect(ok("http://example.com")).toBe(false);
    expect(ok("//evil.example")).toBe(false);
    expect(ok("javascript:alert(1)")).toBe(false);
  });
});
