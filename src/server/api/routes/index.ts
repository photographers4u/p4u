import { Hono } from "hono";
import { accountRouter } from "./account";
import { adminNotificationRouter } from "./admin-notification";
import { adminPhotographerRouter } from "./admin-photographer";
import { adminSearchRouter } from "./admin-search";
import { adminStaffRouter } from "./admin-staff";
import {
  adminBillingRouter,
  cashfreeWebhookRouter,
  studioBillingRouter,
} from "./billing";
import { bookmarkRouter } from "./bookmark";
import {
  mediaCallbackRouter,
  sheetPublicRouter,
  studioSheetRouter,
} from "./contact-sheet";
import { internalRouter } from "./internal";
import { mobileRouter } from "./mobile";
import { notificationRouter } from "./notification";
import { photographerRouter } from "./photographer";
import { photographerContactRouter } from "./photographer-contact";
import { photographerEventRouter } from "./photographer-event";
import { photographerUploadRouter } from "./photographer-upload";
import { photographersRouter } from "./photographers";
import {
  adminReviewRouter,
  reviewPublicRouter,
  studioReviewRouter,
} from "./reviews";
import { siteAnalyticsRouter } from "./site-analytics";
import { specialitiesRouter } from "./specialities";
import { studioInviteRouter, studioRouter } from "./studio";
import { studioAvailabilityRouter } from "./studio-availability";
import { deliveryPublicRouter, studioDeliveryRouter } from "./studio-delivery";
import { invoicePublicRouter, studioInvoiceRouter } from "./studio-invoices";
import {
  studioDataRouter,
  studioFinanceRouter,
  studioLandingRouter,
  studioPublicRouter,
  studioQuotationRouter,
  studioRequestRouter,
  studioTaskRouter,
} from "./studio-ops";
import { verificationRouter } from "./verification";

export const routes = new Hono()
  .route("/account", accountRouter)
  .route("/admin/photographers", adminPhotographerRouter)
  .route("/admin/staff", adminStaffRouter)
  .route("/admin/search", adminSearchRouter)
  .route("/admin/notifications", adminNotificationRouter)
  .route("/bookmark", bookmarkRouter)
  .route("/mobile", mobileRouter)
  .route("/notification", notificationRouter)
  .route("/photographer/contact", photographerContactRouter)
  .route("/photographer/event", photographerEventRouter)
  .route("/photographer", photographerRouter)
  .route("/photographer/uploads", photographerUploadRouter)
  .route("/photographers", photographersRouter)
  .route("/site-analytics", siteAnalyticsRouter)
  .route("/specialities", specialitiesRouter)
  .route("/studio", studioRouter)
  .route("/studio/finance", studioFinanceRouter)
  .route("/studio/quotations", studioQuotationRouter)
  .route("/studio/tasks", studioTaskRouter)
  .route("/studio/requests", studioRequestRouter)
  .route("/studio/data", studioDataRouter)
  .route("/studio/landing-page", studioLandingRouter)
  .route("/studio/deliveries", studioDeliveryRouter)
  .route("/studio/invoices", studioInvoiceRouter)
  .route("/studio/availability", studioAvailabilityRouter)
  .route("/studio/reviews", studioReviewRouter)
  .route("/studio/billing", studioBillingRouter)
  .route("/studio/contact-sheets", studioSheetRouter)
  .route("/admin/billing", adminBillingRouter)
  .route("/webhooks/cashfree", cashfreeWebhookRouter)
  .route("/admin/reviews", adminReviewRouter)
  .route("/studio-public/reviews", reviewPublicRouter)
  .route("/studio-public/invoices", invoicePublicRouter)
  .route("/studio-public/d", deliveryPublicRouter)
  .route("/studio-public/sheets", sheetPublicRouter)
  .route("/studio-public", studioPublicRouter)
  .route("/studio-invites", studioInviteRouter)
  .route("/verification", verificationRouter)
  .route("/internal/media", mediaCallbackRouter)
  .route("/internal", internalRouter);

export type RoutesType = typeof routes;
