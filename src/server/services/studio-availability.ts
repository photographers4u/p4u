import "server-only";

import { addDays, todayKey } from "@/lib/studio";
import { collections } from "@/server/db";
import { getEventDays } from "@/server/db/dal/studio-availability";
import { BadRequestError } from "@/server/db/helpers/errors";
import { requireStudio } from "@/server/services/studio";
import type { AvailabilityBlockInput } from "@/zod/schema/studio-availability";

/** How far ahead clients can check, and how many days off can be set. */
export const AVAILABILITY_DAYS_AHEAD = 540;
const MAX_BLOCKS = 400;

/** Studio's own view: settings, days off, and which days shoots hold. */
export async function getStudioAvailability(studioId: string) {
  const studio = await collections.studio.findOne(
    { _id: studioId },
    { projection: { availability: 1 } },
  );
  const today = todayKey();
  const to = addDays(today, AVAILABILITY_DAYS_AHEAD);
  const shoots = await getEventDays([studioId], today, to);
  const byDay = new Map<string, string[]>();
  for (const row of shoots) {
    byDay.set(row.day, [...(byDay.get(row.day) ?? []), row.project]);
  }
  return {
    public: studio?.availability?.public === true,
    blocks: (studio?.availability?.blocks ?? [])
      .filter((block) => block.date >= today)
      .sort((a, b) => a.date.localeCompare(b.date)),
    shootDays: [...byDay.entries()]
      .map(([date, projects]) => ({ date, projects }))
      .sort((a, b) => a.date.localeCompare(b.date)),
  };
}

export type StudioAvailability = Awaited<
  ReturnType<typeof getStudioAvailability>
>;

export async function setAvailabilityPublic(userId: string, value: boolean) {
  const studio = await requireStudio(userId, "settings.manage");
  await collections.studio.updateOne(
    { _id: studio.id },
    { $set: { "availability.public": value, updatedAt: new Date() } },
  );
}

export async function addAvailabilityBlock(
  userId: string,
  input: AvailabilityBlockInput,
) {
  const studio = await requireStudio(userId, "settings.manage");
  const today = todayKey();
  if (input.date < today) {
    throw new BadRequestError("Pick today or a future date.");
  }
  if (input.date > addDays(today, AVAILABILITY_DAYS_AHEAD)) {
    throw new BadRequestError("That date is too far ahead.");
  }
  // Drop past days first so the list stays short.
  await collections.studio.updateOne(
    { _id: studio.id },
    { $pull: { "availability.blocks": { date: { $lt: today } } } },
  );
  const result = await collections.studio.updateOne(
    {
      _id: studio.id,
      "availability.blocks.date": { $ne: input.date },
      [`availability.blocks.${MAX_BLOCKS - 1}`]: { $exists: false },
    },
    {
      $push: {
        "availability.blocks": { date: input.date, note: input.note },
      },
      $set: { updatedAt: new Date() },
    },
  );
  if (result.matchedCount === 0) {
    // Already blocked: update the note instead.
    const updated = await collections.studio.updateOne(
      { _id: studio.id, "availability.blocks.date": input.date },
      { $set: { "availability.blocks.$.note": input.note } },
    );
    if (updated.matchedCount === 0) {
      throw new BadRequestError("You've reached the limit of days off.");
    }
  }
}

export async function removeAvailabilityBlock(userId: string, date: string) {
  const studio = await requireStudio(userId, "settings.manage");
  await collections.studio.updateOne(
    { _id: studio.id },
    {
      $pull: { "availability.blocks": { date } },
      $set: { updatedAt: new Date() },
    },
  );
}

/**
 * Busy days for a public profile, or null when the studio hasn't opted in.
 * Only dates leave the server, never project names or notes.
 */
export async function getPublicBusyDates(photographerId: string) {
  const photographer = await collections.photographer.findOne(
    { _id: photographerId },
    { projection: { userId: 1 } },
  );
  if (!photographer) return null;
  const studio = await collections.studio.findOne(
    { ownerId: photographer.userId },
    { projection: { _id: 1, availability: 1 } },
  );
  if (!studio?.availability?.public) return null;
  const today = todayKey();
  const to = addDays(today, AVAILABILITY_DAYS_AHEAD);
  const days = new Set<string>(
    (studio.availability.blocks ?? [])
      .map((block) => block.date)
      .filter((date) => date >= today && date < to),
  );
  for (const row of await getEventDays([studio._id], today, to)) {
    days.add(row.day);
  }
  return { from: today, to, busy: [...days].sort() };
}

export { getBusyPhotographerIds } from "@/server/db/dal/studio-availability";
