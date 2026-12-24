import type { CollectionDefinition } from "../helpers/mongo";
import { adminBroadcast } from "./admin-broadcast";
import { account, session, user, verification } from "./auth-schema";
import {
  billingEvent,
  billingPayment,
  platformCounter,
  platformPlan,
  platformSetting,
  studioSubscription,
} from "./billing";
import { bookmarks } from "./bookmark";
import { studioSheet, studioSheetPhoto } from "./contact-sheet";
import { notification } from "./notification";
import { photographer } from "./photographer";
import { photographerContact } from "./photographer-contact";
import { photographerEvent } from "./photographer-event";
import { photographerReview } from "./photographer-review";
import { photographerSpeciality } from "./photographer-speciality";
import { photographerUpload } from "./photographer-upload";
import { siteEvent, sitePageview, siteSession } from "./site-analytics";
import { speciality } from "./speciality";
import { staffActivity } from "./staff-activity";
import { staffNote } from "./staff-note";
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
import { studioInvoice } from "./studio-invoice";
import { userDevice } from "./user-device";

export * from "./admin-broadcast";
export * from "./auth-schema";
export * from "./billing";
export * from "./bookmark";
export * from "./contact-sheet";
export * from "./notification";
export * from "./photographer";
export * from "./photographer-contact";
export * from "./photographer-event";
export * from "./photographer-review";
export * from "./photographer-speciality";
export * from "./photographer-upload";
export * from "./site-analytics";
export * from "./speciality";
export * from "./staff-activity";
export * from "./staff-note";
export * from "./studio";
export * from "./studio-invoice";
export * from "./user-device";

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
  staffActivity,
  staffNote,
  studio,
  studioMember,
  studioEnquiry,
  studioProject,
  studioTransaction,
  studioQuotation,
  studioInvoice,
  photographerReview,
  studioTask,
  studioClientRequest,
  studioDataRecord,
  studioLandingVisit,
  studioDelivery,
  siteSession,
  sitePageview,
  siteEvent,
  platformPlan,
  studioSubscription,
  billingPayment,
  billingEvent,
  platformCounter,
  platformSetting,
  studioSheet,
  studioSheetPhoto,
  userDevice,
  adminBroadcast,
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
  staffActivity: staffActivity.name,
  staffNote: staffNote.name,
  studio: studio.name,
  studioMember: studioMember.name,
  studioEnquiry: studioEnquiry.name,
  studioProject: studioProject.name,
  studioTransaction: studioTransaction.name,
  studioQuotation: studioQuotation.name,
  studioInvoice: studioInvoice.name,
  photographerReview: photographerReview.name,
  studioTask: studioTask.name,
  studioClientRequest: studioClientRequest.name,
  studioDataRecord: studioDataRecord.name,
  studioLandingVisit: studioLandingVisit.name,
  studioDelivery: studioDelivery.name,
  siteSession: siteSession.name,
  sitePageview: sitePageview.name,
  siteEvent: siteEvent.name,
  platformPlan: platformPlan.name,
  studioSubscription: studioSubscription.name,
  billingPayment: billingPayment.name,
  billingEvent: billingEvent.name,
  platformCounter: platformCounter.name,
  platformSetting: platformSetting.name,
  studioSheet: studioSheet.name,
  studioSheetPhoto: studioSheetPhoto.name,
  userDevice: userDevice.name,
  adminBroadcast: adminBroadcast.name,
} as const;
