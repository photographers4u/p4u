import "server-only";

import {
  createHash,
  createHmac,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import { env } from "@/lib/env";
import { contractSectionsFor } from "@/lib/studio-contract";
import { collections } from "@/server/db";
import { BadRequestError, NotFoundError } from "@/server/db/helpers/errors";
import type { StudioProjectDoc } from "@/server/db/schema";
import {
  clearAttempts,
  reserveAttempt,
  wrongAttemptError,
} from "@/server/lib/attempt-lock";
import { requireStudio } from "@/server/services/studio";
import { notifyStudioOwner } from "@/server/services/studio-notify";
import type { ProjectContractInput } from "@/zod/schema/studio";

const PIN_LOCK_FIELDS = {
  failures: "portalPinFailures",
  lockedUntil: "portalPinLockedUntil",
};
export const PORTAL_ACCESS_MAX_AGE = 60 * 60 * 24 * 30;

/** One cookie per portal, so unlocking one project doesn't unlock others. */
export function portalAccessCookieName(token: string) {
  return `p4u_portal_${token}`;
}

/** Proof of the current PIN: changing the PIN logs everyone out. */
function accessValue(token: string, pin: string) {
  return createHmac("sha256", env.BETTER_AUTH_SECRET)
    .update(`portal:${token}:${pin}`)
    .digest("base64url");
}

export function hasPortalAccess(
  project: Pick<StudioProjectDoc, "portalPin">,
  token: string,
  cookieValue: string | undefined,
) {
  if (!project.portalPin) return true;
  if (!cookieValue) return false;
  const expected = Buffer.from(accessValue(token, project.portalPin));
  const actual = Buffer.from(cookieValue);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Reads a cookie from a raw `Cookie` header. */
export function readCookie(header: string | undefined | null, name: string) {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/** Checks the PIN with a short lockout after repeated wrong guesses. */
export async function unlockPortal(token: string, pin: string) {
  const project = await collections.studioProject.findOne(
    { portalToken: token },
    {
      projection: {
        portalPin: 1,
        portalPinFailures: 1,
        portalPinLockedUntil: 1,
      },
    },
  );
  if (!project) throw new NotFoundError("This portal link isn't valid.");
  if (!project.portalPin) return accessValue(token, "");

  const filter = { _id: project._id };
  // Counts this guess (and refuses it while locked) before the PIN is checked.
  await reserveAttempt(collections.studioProject, filter, PIN_LOCK_FIELDS);

  const ok = timingSafeEqual(
    Buffer.from(pin.padEnd(8)),
    Buffer.from(project.portalPin.padEnd(8)),
  );
  if (!ok) {
    throw await wrongAttemptError(
      collections.studioProject,
      filter,
      PIN_LOCK_FIELDS,
      "That PIN isn't right. Check with your studio.",
    );
  }

  await clearAttempts(collections.studioProject, filter, PIN_LOCK_FIELDS);
  return accessValue(token, project.portalPin);
}

/** Loads a portal project and enforces its PIN. */
export async function requirePortalProject(
  token: string,
  cookieValue: string | undefined,
) {
  const project = await collections.studioProject.findOne({
    portalToken: token,
  });
  if (!project) throw new NotFoundError("This portal link isn't valid.");
  if (!hasPortalAccess(project, token, cookieValue)) {
    throw new BadRequestError("Enter the portal PIN first.");
  }
  return project;
}

export async function signPortalContract(
  token: string,
  cookieValue: string | undefined,
  name: string,
  meta: { ip: string | null; userAgent: string | null } = {
    ip: null,
    userAgent: null,
  },
) {
  const project = await requirePortalProject(token, cookieValue);

  if (project.contractVisible === false) {
    throw new BadRequestError("There's no contract to sign on this project.");
  }
  if (project.contractSignature) return project.contractSignature;

  const studio = await collections.studio.findOne(
    { _id: project.studioId },
    { projection: { name: 1, contractTemplate: 1 } },
  );
  // Freeze exactly what the client is agreeing to.
  const sections = contractSectionsFor({
    studioName: studio?.name ?? "The studio",
    clientName: project.clientName,
    template: studio?.contractTemplate,
  });
  const terms = project.contractTerms ?? null;
  const signature = {
    name: name.trim(),
    signedAt: new Date(),
    terms,
    sections,
    documentHash: createHash("sha256")
      .update(JSON.stringify({ sections, terms }))
      .digest("hex"),
    ip: meta.ip,
    userAgent: meta.userAgent?.slice(0, 300) ?? null,
  };
  const result = await collections.studioProject.updateOne(
    { _id: project._id, contractSignature: { $in: [null] } },
    {
      $set: {
        contractSignature: signature,
        contractStatus: "accepted",
        updatedAt: new Date(),
      },
    },
  );
  if (result.modifiedCount > 0) {
    await notifyStudioOwner(project.studioId, {
      type: "contract_signed",
      title: `${signature.name} signed the contract`,
      body: project.name,
      link: `/studio/projects/${project._id}`,
    });
  }
  return signature;
}

// ---------------------------------------------------------------------------
// Studio side
// ---------------------------------------------------------------------------

export function generatePortalPin() {
  return String(randomInt(0, 10_000)).padStart(4, "0");
}

export async function updateProjectContract(
  userId: string,
  projectId: string,
  input: ProjectContractInput,
) {
  const studio = await requireStudio(userId);
  const set: Partial<StudioProjectDoc> = { updatedAt: new Date() };

  if (input.visible !== undefined) set.contractVisible = input.visible;
  if (input.requireSignature !== undefined) {
    set.contractRequireSignature = input.requireSignature;
  }
  if (input.terms !== undefined) set.contractTerms = input.terms || null;
  if (input.pin !== undefined) {
    set.portalPin = input.pin;
    set.portalPinFailures = 0;
    set.portalPinLockedUntil = null;
  }
  if (input.resetSignature) {
    set.contractSignature = null;
    set.contractStatus = "sent";
  }

  const result = await collections.studioProject.updateOne(
    { _id: projectId, studioId: studio.id },
    { $set: set },
  );
  if (result.matchedCount === 0) throw new NotFoundError("Project not found.");
}
