import "server-only";

import { collections } from "@/server/db";

export type StudioProof = {
  /** Published photographer profiles on Photographers4U. */
  photographers: number;
  /** Enquiries recorded across every studio in P4U Studio. */
  leads: number;
};

/**
 * Live numbers for the social-proof section of the Studio sales page. If the
 * database can't be read the section simply hides (both come back as 0).
 */
export async function getStudioProof(): Promise<StudioProof> {
  try {
    const [photographers, leads] = await Promise.all([
      collections.photographer.countDocuments({ isPublished: true }),
      collections.studioEnquiry.estimatedDocumentCount(),
    ]);
    return { photographers, leads };
  } catch (error) {
    console.error("[p4u-studio] could not load proof numbers", error);
    return { photographers: 0, leads: 0 };
  }
}

/**
 * Rounds down to a figure that reads as honest: 1,234 → "1,200+",
 * 86 → "80+". Never rounds up.
 */
export function formatProofNumber(value: number) {
  const step = value >= 1000 ? 100 : 10;
  const floored = Math.floor(value / step) * step;
  return `${floored.toLocaleString("en-IN")}+`;
}
