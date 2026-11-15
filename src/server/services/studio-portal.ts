import "server-only";

import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/env";
import { collections } from "@/server/db";
import { BadRequestError, NotFoundError } from "@/server/db/helpers/errors";
import type { StudioProjectDoc } from "@/server/db/schema";
import { requireStudio } from "@/server/services/studio";
import type { ProjectContractInput } from "@/zod/schema/studio";

const MAX_PIN_ATTEMPTS = 5;
const PIN_LOCK_MINUTES = 15;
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

  const now = new Date();
  if (project.portalPinLockedUntil && project.portalPinLockedUntil > now) {
    const minutes = Math.ceil(
      (project.portalPinLockedUntil.getTime() - now.getTime()) / 60_000,
    );
    throw new BadRequestError(
      `Too many wrong attempts. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
    );
  }

  const ok = timingSafeEqual(
    Buffer.from(pin.padEnd(8)),
    Buffer.from(project.portalPin.padEnd(8)),
  );

  if (!ok) {
    const failures = (project.portalPinFailures ?? 0) + 1;
    const locked = failures >= MAX_PIN_ATTEMPTS;
    await collections.studioProject.updateOne(
      { _id: project._id },
      {
        $set: locked
          ? {
              portalPinFailures: 0,
              portalPinLockedUntil: new Date(
                now.getTime() + PIN_LOCK_MINUTES * 60_000,
              ),
            }
          : { portalPinFailures: failures },
      },
    );
    throw new BadRequestError(
      locked
        ? `Too many wrong attempts. Try again in ${PIN_LOCK_MINUTES} minutes.`
        : "That PIN isn't right. Check with your studio.",
    );
  }

  if (project.portalPinFailures || project.portalPinLockedUntil) {
    await collections.studioProject.updateOne(
      { _id: project._id },
      { $set: { portalPinFailures: 0, portalPinLockedUntil: null } },
    );
  }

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
) {
  const project = await requirePortalProject(token, cookieValue);

  if (project.contractVisible === false) {
    throw new BadRequestError("There's no contract to sign on this project.");
  }
  if (project.contractSignature) return project.contractSignature;

  const signature = {
    name: name.trim(),
    signedAt: new Date(),
    terms: project.contractTerms ?? null,
  };
  await collections.studioProject.updateOne(
    { _id: project._id, contractSignature: { $in: [null] } },
    {
      $set: {
        contractSignature: signature,
        contractStatus: "accepted",
        updatedAt: new Date(),
      },
    },
  );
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
