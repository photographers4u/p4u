import "server-only";

import type { Collection, Document, Filter } from "mongodb";
import { BadRequestError } from "@/server/db/helpers/errors";

/** Guesses allowed before each lock. */
export const MAX_ATTEMPTS_PER_LOCK = 5;
const BASE_LOCK_MINUTES = 15;
const MAX_LOCK_MINUTES = 24 * 60;

type LockFields = { failures: string; lockedUntil: string };

function lockedMessage(until: Date, now: Date) {
  const minutes = Math.max(
    1,
    Math.ceil((until.getTime() - now.getTime()) / 60_000),
  );
  const wait =
    minutes >= 60
      ? `${Math.ceil(minutes / 60)} hour${minutes >= 120 ? "s" : ""}`
      : `${minutes} minute${minutes === 1 ? "" : "s"}`;
  return `Too many wrong attempts. Try again in ${wait}.`;
}

/**
 * Reserves one guess for a PIN or password check, atomically.
 *
 * Every attempt is counted before the secret is checked, in a single update
 * that also refuses the attempt while a lock is active. Parallel requests
 * therefore cannot all slip past the limit: the 5th, 10th, ... reservation
 * sets the lock, and later ones match no document. The count is not reset
 * when a lock expires, so each further lock doubles (15 min → 24 h cap).
 * Call {@link clearAttempts} after a correct guess.
 */
export async function reserveAttempt<T extends Document>(
  collection: Collection<T>,
  filter: Filter<T>,
  fields: LockFields,
) {
  const now = new Date();
  const failures = `$${fields.failures}`;

  const reserved = await collection.findOneAndUpdate(
    {
      ...filter,
      $or: [
        { [fields.lockedUntil]: null },
        { [fields.lockedUntil]: { $lte: now } },
      ],
    } as Filter<T>,
    [
      {
        $set: { [fields.failures]: { $add: [{ $ifNull: [failures, 0] }, 1] } },
      },
      {
        $set: {
          [fields.lockedUntil]: {
            $cond: [
              { $eq: [{ $mod: [failures, MAX_ATTEMPTS_PER_LOCK] }, 0] },
              {
                $add: [
                  now,
                  {
                    $multiply: [
                      60_000,
                      {
                        $min: [
                          MAX_LOCK_MINUTES,
                          {
                            $multiply: [
                              BASE_LOCK_MINUTES,
                              {
                                $pow: [
                                  2,
                                  {
                                    $subtract: [
                                      {
                                        $divide: [
                                          failures,
                                          MAX_ATTEMPTS_PER_LOCK,
                                        ],
                                      },
                                      1,
                                    ],
                                  },
                                ],
                              },
                            ],
                          },
                        ],
                      },
                    ],
                  },
                ],
              },
              `$${fields.lockedUntil}`,
            ],
          },
        },
      },
    ],
    { returnDocument: "after", projection: { _id: 1 } },
  );

  if (reserved) return;

  // Either the record is missing (caller already checked) or it is locked.
  const current = await collection.findOne(filter, {
    projection: { [fields.lockedUntil]: 1 },
  });
  const until = current?.[fields.lockedUntil] as Date | null | undefined;
  throw new BadRequestError(
    lockedMessage(
      until && until > now ? until : new Date(now.getTime() + 60_000),
      now,
    ),
  );
}

/** Clears the counter after a correct guess. */
export async function clearAttempts<T extends Document>(
  collection: Collection<T>,
  filter: Filter<T>,
  fields: LockFields,
) {
  await collection.updateOne(filter, {
    $set: { [fields.failures]: 0, [fields.lockedUntil]: null },
  } as Document);
}

/** Message for a wrong guess, warning when the next one will lock. */
export async function wrongAttemptError<T extends Document>(
  collection: Collection<T>,
  filter: Filter<T>,
  fields: LockFields,
  message: string,
) {
  const current = await collection.findOne(filter, {
    projection: { [fields.failures]: 1, [fields.lockedUntil]: 1 },
  });
  const until = current?.[fields.lockedUntil] as Date | null | undefined;
  const now = new Date();
  if (until && until > now)
    return new BadRequestError(lockedMessage(until, now));
  return new BadRequestError(message);
}
