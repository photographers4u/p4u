import "server-only";

import type { Collection, Document } from "mongodb";
import { collections } from "@/server/db";
import { ConflictError, NotFoundError } from "@/server/db/helpers/errors";

/**
 * Enquiries and quotations each point at the one project they became.
 * Converting one into a project used to be read-then-create, so a double
 * click (or two tabs) produced two projects and two advance payments. These
 * helpers reserve the link atomically *before* the project is created.
 */
type LinkedDoc = {
  _id: string;
  studioId: string;
  projectId: string | null;
  updatedAt: Date;
};

/**
 * A link to a project that doesn't exist is normally another request still
 * creating it. Links older than this are leftovers (e.g. from before project
 * deletion cleared them) and may be taken over.
 */
const STALE_LINK_MS = 2 * 60 * 1000;

export type ClaimResult =
  | { claimed: true }
  | { claimed: false; existingProjectId: string };

function asLinked<T extends Document>(collection: Collection<T>) {
  return collection as unknown as Collection<LinkedDoc>;
}

/** Reserves `doc.projectId` for `projectId`, or reports the project it already has. */
export async function claimProjectLink<T extends Document>(
  collection: Collection<T>,
  studioId: string,
  id: string,
  projectId: string,
): Promise<ClaimResult> {
  const linked = asLinked(collection);
  const now = new Date();

  const fresh = await linked.findOneAndUpdate(
    { _id: id, studioId, projectId: null },
    { $set: { projectId, updatedAt: now } },
    { projection: { _id: 1 } },
  );
  if (fresh) return { claimed: true };

  const current = await linked.findOne(
    { _id: id, studioId },
    { projection: { projectId: 1, updatedAt: 1 } },
  );
  if (!current) throw new NotFoundError("Not found.");
  if (!current.projectId) {
    // Released between our two reads; try once more.
    return claimProjectLink(collection, studioId, id, projectId);
  }

  const project = await collections.studioProject.findOne(
    { _id: current.projectId, studioId },
    { projection: { _id: 1 } },
  );
  if (project) return { claimed: false, existingProjectId: project._id };

  if (now.getTime() - current.updatedAt.getTime() < STALE_LINK_MS) {
    // Another click is creating it right now: wait for it rather than
    // showing the second click an error.
    const created = await waitForProject(studioId, current.projectId);
    if (created) return { claimed: false, existingProjectId: created };
    throw new ConflictError(
      "This is already being booked. Refresh in a moment.",
    );
  }

  const takeover = await linked.findOneAndUpdate(
    { _id: id, studioId, projectId: current.projectId },
    { $set: { projectId, updatedAt: now } },
    { projection: { _id: 1 } },
  );
  if (takeover) return { claimed: true };
  throw new ConflictError("This is already being booked. Refresh in a moment.");
}

async function waitForProject(studioId: string, projectId: string) {
  for (let attempt = 0; attempt < 10; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 200));
    const project = await collections.studioProject.findOne(
      { _id: projectId, studioId },
      { projection: { _id: 1 } },
    );
    if (project) return project._id;
  }
  return null;
}

/** Undoes a claim when creating the project failed. */
export async function releaseProjectLink<T extends Document>(
  collection: Collection<T>,
  studioId: string,
  id: string,
  projectId: string,
) {
  await asLinked(collection).updateOne(
    { _id: id, studioId, projectId },
    { $set: { projectId: null, updatedAt: new Date() } },
  );
}

/** Points a document at an existing project (only if it has none yet). */
export async function linkToExistingProject<T extends Document>(
  collection: Collection<T>,
  studioId: string,
  id: string,
  projectId: string,
) {
  await asLinked(collection).updateOne(
    { _id: id, studioId, projectId: null },
    { $set: { projectId, updatedAt: new Date() } },
  );
}

/** Clears links to a deleted project so its enquiry/quote can be booked again. */
export async function unlinkDeletedProject(
  studioId: string,
  projectId: string,
) {
  const set = { $set: { projectId: null, updatedAt: new Date() } };
  await Promise.all([
    asLinked(collections.studioEnquiry).updateMany(
      { studioId, projectId },
      set,
    ),
    asLinked(collections.studioQuotation).updateMany(
      { studioId, projectId },
      set,
    ),
  ]);
}
