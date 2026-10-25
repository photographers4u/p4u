import type { CollectionDefinition } from "../helpers/mongo";
import { account, session, user, verification } from "./auth-schema";
import { bookmarks } from "./bookmark";
import { notification } from "./notification";
import { photographer } from "./photographer";
import { photographerContact } from "./photographer-contact";
import { photographerEvent } from "./photographer-event";
import { photographerSpeciality } from "./photographer-speciality";
import { photographerUpload } from "./photographer-upload";
import { speciality } from "./speciality";

export * from "./auth-schema";
export * from "./bookmark";
export * from "./notification";
export * from "./photographer";
export * from "./photographer-contact";
export * from "./photographer-event";
export * from "./photographer-speciality";
export * from "./photographer-upload";
export * from "./speciality";

/**
 * Every collection, in parent -> child order (the order the old foreign keys
 * required, and the order the Postgres data migration copies in).
 */
export const collectionDefinitions: readonly CollectionDefinition[] = [
  user,
  session,
  account,
  verification,
  speciality,
  photographer,
  photographerContact,
  photographerSpeciality,
  photographerUpload,
  photographerEvent,
  bookmarks,
  notification,
];

export const COLLECTIONS = {
  user: user.name,
  session: session.name,
  account: account.name,
  verification: verification.name,
  bookmark: bookmarks.name,
  notification: notification.name,
  photographer: photographer.name,
  photographerContact: photographerContact.name,
  photographerEvent: photographerEvent.name,
  photographerSpeciality: photographerSpeciality.name,
  photographerUpload: photographerUpload.name,
  speciality: speciality.name,
} as const;
