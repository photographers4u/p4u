import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { hashPassword, verifyPassword } from "better-auth/crypto";
import type { Filter, Sort } from "mongodb";
import { customAlphabet } from "nanoid";
import { createBlock, defaultDeliveryDesign } from "@/lib/delivery";
import { env } from "@/lib/env";
import { collections } from "@/server/db";
import { studioProjectDal } from "@/server/db/dal/studio";
import { newId, timestampFields } from "@/server/db/helpers/base-column";
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from "@/server/db/helpers/errors";
import { escapeRegex, isDuplicateKeyError } from "@/server/db/helpers/mongo";
import type { StudioDeliveryDoc } from "@/server/db/schema";
import {
  clearAttempts,
  reserveAttempt,
  wrongAttemptError,
} from "@/server/lib/attempt-lock";
import { requireStudio } from "@/server/services/studio";
import type {
  DeliveryBlock,
  DeliveryContentInput,
  DeliveryPasswordInput,
  DeliveryStatus,
} from "@/zod/schema/studio-delivery";

const PASSWORD_LOCK_FIELDS = {
  failures: "passwordFailures",
  lockedUntil: "passwordLockedUntil",
};

const newSlug = customAlphabet("0123456789abcdefghijklmnopqrstuvwxyz", 7);

/** A deliverables page as the Studio UI sees it: never the password hash. */
export type DeliveryRecord = Omit<StudioDeliveryDoc, "_id" | "password"> & {
  id: string;
  password: { hint: string | null } | null;
};

function toDeliveryRecord(doc: StudioDeliveryDoc): DeliveryRecord {
  const { _id, password, ...rest } = doc;
  return {
    id: _id,
    ...rest,
    password: password ? { hint: password.hint } : null,
  };
}

export type DeliverySort = "updated" | "name" | "created";

export async function listDeliveries(
  userId: string,
  filters: { q?: string; status?: DeliveryStatus; sort?: DeliverySort } = {},
) {
  const studio = await requireStudio(userId, "production.manage");
  const query: Filter<StudioDeliveryDoc> = { studioId: studio.id };
  const q = filters.q?.trim();

  if (q) query.name = { $regex: escapeRegex(q), $options: "i" };
  if (filters.status) query.status = filters.status;

  const sort: Sort =
    filters.sort === "name"
      ? { name: 1 }
      : filters.sort === "created"
        ? { createdAt: -1 }
        : { updatedAt: -1 };

  const [rows, counts] = await Promise.all([
    collections.studioDelivery.find(query).sort(sort).limit(500).toArray(),
    collections.studioDelivery
      .aggregate<{ _id: DeliveryStatus; count: number }>([
        { $match: { studioId: studio.id } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ])
      .toArray(),
  ]);

  const projectIds = [...new Set(rows.map((row) => row.projectId))];
  const projects = projectIds.length
    ? await collections.studioProject
        .find(
          { _id: { $in: projectIds }, studioId: studio.id },
          { projection: { name: 1, clientName: 1 } },
        )
        .toArray()
    : [];
  const projectById = new Map(projects.map((p) => [p._id, p]));

  return {
    deliveries: rows.map((row) => ({
      ...toDeliveryRecord(row),
      projectName: projectById.get(row.projectId)?.name ?? null,
      clientName: projectById.get(row.projectId)?.clientName ?? null,
    })),
    counts: Object.fromEntries(
      counts.map((row) => [row._id, row.count]),
    ) as Partial<Record<DeliveryStatus, number>>,
  };
}

/** Projects that don't have a deliverables page yet (for "New page"). */
export async function listProjectsWithoutDelivery(userId: string) {
  const studio = await requireStudio(userId, "production.manage");
  const taken = await collections.studioDelivery.distinct("projectId", {
    studioId: studio.id,
  });

  const rows = await collections.studioProject
    .find(
      { studioId: studio.id, _id: { $nin: taken } },
      { projection: { name: 1, clientName: 1 } },
    )
    .sort({ createdAt: -1 })
    .limit(500)
    .toArray();

  return rows.map((row) => ({
    id: row._id,
    name: row.name,
    clientName: row.clientName,
  }));
}

export async function getDelivery(userId: string, id: string) {
  const studio = await requireStudio(userId, "production.manage");
  const doc = await collections.studioDelivery.findOne({
    _id: id,
    studioId: studio.id,
  });

  if (!doc) throw new NotFoundError("Deliverables page not found.");
  return toDeliveryRecord(doc);
}

export async function getDeliveryForProject(
  studioId: string,
  projectId: string,
) {
  const doc = await collections.studioDelivery.findOne({
    studioId,
    projectId,
  });
  return doc ? toDeliveryRecord(doc) : null;
}

/**
 * Starts a project's deliverables page: a thank-you note, then one section
 * per event with an empty link card ready to fill in. Returns the existing
 * page if the project already has one.
 */
export async function createDelivery(userId: string, projectId: string) {
  const studio = await requireStudio(userId, "production.manage");
  const project = await studioProjectDal.get(studio.id, projectId);

  if (!project) throw new NotFoundError("Project not found.");

  const existing = await getDeliveryForProject(studio.id, projectId);
  if (existing) return existing;

  const blocks: DeliveryBlock[] = [
    {
      ...createBlock("text"),
      type: "text",
      text: "Thank you for trusting us with your special day. Here are all your deliverables in one place.",
    } as DeliveryBlock,
  ];

  const events = [...project.events].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
  for (const event of events) {
    blocks.push(
      { ...createBlock("heading"), text: event.name } as DeliveryBlock,
      createBlock("link"),
    );
  }
  if (events.length === 0) blocks.push(createBlock("link"));

  for (let attempt = 0; attempt < 3; attempt++) {
    const doc: StudioDeliveryDoc = {
      _id: newId(),
      studioId: studio.id,
      projectId,
      slug: newSlug(),
      name: project.name,
      status: "draft",
      theme: "classic",
      design: defaultDeliveryDesign("classic"),
      blocks,
      password: null,
      ...timestampFields(),
    };

    try {
      await collections.studioDelivery.insertOne(doc);
      return toDeliveryRecord(doc);
    } catch (error) {
      if (!isDuplicateKeyError(error)) throw error;
      // Lost a race for this project: hand back the page that won.
      const raced = await getDeliveryForProject(studio.id, projectId);
      if (raced) return raced;
    }
  }

  throw new ConflictError("Couldn't create the page. Try again.");
}

async function updateOwned(
  userId: string,
  id: string,
  update: Partial<StudioDeliveryDoc>,
) {
  const studio = await requireStudio(userId, "production.manage");
  const doc = await collections.studioDelivery.findOneAndUpdate(
    { _id: id, studioId: studio.id },
    { $set: { ...update, updatedAt: new Date() } },
    { returnDocument: "after" },
  );

  if (!doc) throw new NotFoundError("Deliverables page not found.");
  return toDeliveryRecord(doc);
}

export async function updateDeliveryContent(
  userId: string,
  id: string,
  input: DeliveryContentInput,
) {
  const ids = new Set(input.blocks.map((block) => block.id));
  if (ids.size !== input.blocks.length) {
    throw new BadRequestError(
      "Two blocks share the same id. Reload and retry.",
    );
  }

  return updateOwned(userId, id, input);
}

export function setDeliveryStatus(
  userId: string,
  id: string,
  status: DeliveryStatus,
) {
  return updateOwned(userId, id, { status });
}

export async function setDeliveryPassword(
  userId: string,
  id: string,
  input: DeliveryPasswordInput,
) {
  return updateOwned(userId, id, {
    password: { hash: await hashPassword(input.password), hint: input.hint },
    passwordFailures: 0,
    passwordLockedUntil: null,
  });
}

export function clearDeliveryPassword(userId: string, id: string) {
  return updateOwned(userId, id, {
    password: null,
    passwordFailures: 0,
    passwordLockedUntil: null,
  });
}

// ---------------------------------------------------------------------------
// Public page (/d/[slug])
// ---------------------------------------------------------------------------

/**
 * Cookie value proving the visitor typed the right password. Tied to the
 * current hash, so changing or removing the password logs everyone out.
 */
function unlockToken(doc: Pick<StudioDeliveryDoc, "_id" | "password">) {
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(`delivery:${doc._id}:${doc.password?.hash ?? ""}`)
    .digest("base64url");
}

function isValidUnlockToken(
  doc: Pick<StudioDeliveryDoc, "_id" | "password">,
  token: string | undefined,
) {
  if (!token) return false;
  const expected = Buffer.from(unlockToken(doc));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/**
 * What a visitor may see at /d/[slug]. Live pages are public (behind the
 * password if set); drafts and archived pages are visible only to the
 * studio owner, as a preview.
 */
export async function getPublicDelivery(
  slug: string,
  {
    viewerUserId,
    unlockCookie,
  }: { viewerUserId: string | null; unlockCookie: string | undefined },
) {
  const doc = await collections.studioDelivery.findOne({ slug });
  if (!doc) return null;

  const studio = await collections.studio.findOne(
    { _id: doc.studioId },
    { projection: { name: 1, ownerId: 1 } },
  );
  if (!studio) return null;

  const isOwner = viewerUserId !== null && viewerUserId === studio.ownerId;
  if (doc.status !== "live" && !isOwner) return null;

  const locked =
    !!doc.password && !isOwner && !isValidUnlockToken(doc, unlockCookie);

  return {
    delivery: toDeliveryRecord(doc),
    studioName: studio.name,
    isOwnerPreview: isOwner,
    locked,
  };
}

/** Checks the password and returns the cookie value to remember it. */
export async function unlockDelivery(slug: string, password: string) {
  const doc = await collections.studioDelivery.findOne(
    { slug, status: "live" },
    { projection: { _id: 1, password: 1 } },
  );

  if (!doc) throw new NotFoundError("This page isn't available.");
  if (!doc.password) return unlockToken(doc);

  const filter = { _id: doc._id };
  // Counted before the (deliberately slow) hash check, so a flood is refused
  // cheaply once locked.
  await reserveAttempt(
    collections.studioDelivery,
    filter,
    PASSWORD_LOCK_FIELDS,
  );

  const ok = await verifyPassword({ hash: doc.password.hash, password });
  if (!ok) {
    throw await wrongAttemptError(
      collections.studioDelivery,
      filter,
      PASSWORD_LOCK_FIELDS,
      "That password isn't right.",
    );
  }

  await clearAttempts(collections.studioDelivery, filter, PASSWORD_LOCK_FIELDS);
  return unlockToken(doc);
}

/** Live deliverables page for the client portal, if there is one. */
export async function getLiveDeliveryForProject(projectId: string) {
  const doc = await collections.studioDelivery.findOne(
    { projectId, status: "live" },
    { projection: { slug: 1, name: 1 } },
  );
  return doc ? { slug: doc.slug, name: doc.name } : null;
}
