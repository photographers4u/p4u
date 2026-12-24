import { collections, type DBClient } from "@/server/db";

/**
 * Application-level replacements for the Postgres foreign keys. MongoDB has
 * no referential actions, so every delete of a parent goes through these.
 *
 *   app_user ──┬─< app_session            ON DELETE CASCADE
 *              ├─< app_account            ON DELETE CASCADE
 *              ├─< app_bookmark           ON DELETE CASCADE
 *              ├─< app_notification       ON DELETE CASCADE
 *              ├─< app_photographer_event ON DELETE SET NULL (viewerUserId)
 *              ├─< app_site_session       ON DELETE SET NULL (userId)
 *              └── app_photographer (1:1) ON DELETE CASCADE
 *                    ├── app_photographer_contact (1:1) ON DELETE CASCADE
 *                    ├─< app_photographer_speciality    ON DELETE CASCADE
 *                    ├─< app_photographer_upload        ON DELETE CASCADE
 *                    └─< app_photographer_event         ON DELETE CASCADE
 *   app_speciality ─< app_photographer_speciality       ON DELETE CASCADE
 */

/** Deletes every document that references a photographer. */
export async function deletePhotographerDependents(
  photographerId: string,
  session?: DBClient,
) {
  await collections.photographerContact.deleteMany(
    { photographerId },
    { session },
  );
  await collections.photographerSpeciality.deleteMany(
    { photographerId },
    { session },
  );
  await collections.photographerUpload.deleteMany(
    { photographerId },
    { session },
  );
  await collections.photographerEvent.deleteMany(
    { photographerId },
    { session },
  );
}

/** Deletes a photographer and every document that referenced it. */
export async function deletePhotographerCascade(
  photographerId: string,
  session?: DBClient,
) {
  await deletePhotographerDependents(photographerId, session);

  return collections.photographer.findOneAndDelete(
    { _id: photographerId },
    { session },
  );
}

/**
 * Removes everything that referenced a user. Called after better-auth deletes
 * the user (it already removes sessions and accounts; repeating it here is a
 * no-op that keeps the cascade complete when called directly).
 */
export async function deleteUserCascade(userId: string, session?: DBClient) {
  const photographer = await collections.photographer.findOne(
    { userId },
    { projection: { _id: 1 }, session },
  );

  if (photographer) {
    await deletePhotographerCascade(photographer._id, session);
  }

  await collections.session.deleteMany({ userId }, { session });
  await collections.account.deleteMany({ userId }, { session });
  await collections.bookmark.deleteMany({ userId }, { session });
  await collections.notification.deleteMany({ userId }, { session });
  await collections.userDevice.deleteMany({ userId }, { session });
  await collections.photographerEvent.updateMany(
    { viewerUserId: userId },
    { $set: { viewerUserId: null } },
    { session },
  );
  await collections.siteSession.updateMany(
    { userId },
    { $set: { userId: null } },
    { session },
  );
}

/** Deletes a speciality and its photographer links. */
export async function deleteSpecialityCascade(
  specialityId: string,
  session?: DBClient,
) {
  await collections.photographerSpeciality.deleteMany(
    { specialityId },
    { session },
  );

  return collections.speciality.findOneAndDelete(
    { _id: specialityId },
    { session },
  );
}
