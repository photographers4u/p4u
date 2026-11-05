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
import {
  studio,
  studioClientRequest,
  studioDataRecord,
  studioDelivery,
  studioEnquiry,
  studioLandingVisit,
  studioMember,
  studioProject,
  studioQuotation,
  studioTask,
  studioTransaction,
} from "./studio";

export * from "./auth-schema";
export * from "./bookmark";
export * from "./notification";
export * from "./photographer";
export * from "./photographer-contact";
export * from "./photographer-event";
export * from "./photographer-speciality";
export * from "./photographer-upload";
export * from "./speciality";
export * from "./studio";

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
  studio,
  studioMember,
  studioEnquiry,
  studioProject,
  studioTransaction,
  studioQuotation,
  studioTask,
  studioClientRequest,
  studioDataRecord,
  studioLandingVisit,
  studioDelivery,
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
  studio: studio.name,
  studioMember: studioMember.name,
  studioEnquiry: studioEnquiry.name,
  studioProject: studioProject.name,
  studioTransaction: studioTransaction.name,
  studioQuotation: studioQuotation.name,
  studioTask: studioTask.name,
  studioClientRequest: studioClientRequest.name,
  studioDataRecord: studioDataRecord.name,
  studioLandingVisit: studioLandingVisit.name,
  studioDelivery: studioDelivery.name,
} as const;
