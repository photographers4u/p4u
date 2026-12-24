import { dateKeyToDate } from "@/lib/studio";
import { collections } from "@/server/db";

/** Project statuses that hold a date. */
const HOLDING_STATUSES = ["active", "completed"];

/** One row per (project, event day) in [from, to). */
export async function getEventDays(
  studioIds: string[],
  from: string,
  to: string,
) {
  const range = { $gte: dateKeyToDate(from), $lt: dateKeyToDate(to) };
  return collections.studioProject
    .aggregate<{ studioId: string; day: string; project: string }>([
      {
        $match: {
          studioId: { $in: studioIds },
          status: { $in: HOLDING_STATUSES },
          "events.date": range,
        },
      },
      { $unwind: "$events" },
      { $match: { "events.date": range } },
      {
        $project: {
          _id: 0,
          studioId: 1,
          project: "$name",
          day: { $dateToString: { date: "$events.date", format: "%Y-%m-%d" } },
        },
      },
    ])
    .toArray();
}

/**
 * Photographers who show availability publicly and are busy on `date`
 * (a day off or a shoot); search hides them when a client picks a date.
 */
export async function getBusyPhotographerIds(date: string) {
  const studios = await collections.studio
    .find(
      { "availability.public": true },
      { projection: { _id: 1, ownerId: 1, availability: 1 } },
    )
    .toArray();
  if (studios.length === 0) return [];
  const busy = new Set(
    studios
      .filter((studio) =>
        studio.availability?.blocks?.some((block) => block.date === date),
      )
      .map((studio) => studio._id),
  );
  const next = new Date(dateKeyToDate(date).getTime() + 864e5)
    .toISOString()
    .slice(0, 10);
  for (const row of await getEventDays(
    studios.map((studio) => studio._id),
    date,
    next,
  )) {
    busy.add(row.studioId);
  }
  if (busy.size === 0) return [];
  const owners = studios
    .filter((studio) => busy.has(studio._id))
    .map((studio) => studio.ownerId);
  const photographers = await collections.photographer
    .find({ userId: { $in: owners } }, { projection: { _id: 1 } })
    .toArray();
  return photographers.map((p) => p._id);
}

/** Photographers with a starting price at or under `budget` (optionally in given specialities). */
export async function getPhotographerIdsWithinBudget(
  budget: number,
  specialityIds?: string[],
) {
  return collections.photographerSpeciality.distinct("photographerId", {
    startingPrice: { $lte: budget },
    ...(specialityIds?.length ? { specialityId: { $in: specialityIds } } : {}),
  });
}
