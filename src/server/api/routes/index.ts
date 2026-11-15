import { Hono } from "hono";
import { accountRouter } from "./account";
import { adminPhotographerRouter } from "./admin-photographer";
import { adminStaffRouter } from "./admin-staff";
import { bookmarkRouter } from "./bookmark";
import { notificationRouter } from "./notification";
import { photographerRouter } from "./photographer";
import { photographerContactRouter } from "./photographer-contact";
import { photographerEventRouter } from "./photographer-event";
import { photographerUploadRouter } from "./photographer-upload";
import { photographersRouter } from "./photographers";
import { specialitiesRouter } from "./specialities";
import { studioInviteRouter, studioRouter } from "./studio";
import { deliveryPublicRouter, studioDeliveryRouter } from "./studio-delivery";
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
  .route("/bookmark", bookmarkRouter)
  .route("/notification", notificationRouter)
  .route("/photographer/contact", photographerContactRouter)
  .route("/photographer/event", photographerEventRouter)
  .route("/photographer", photographerRouter)
  .route("/photographer/uploads", photographerUploadRouter)
  .route("/photographers", photographersRouter)
  .route("/specialities", specialitiesRouter)
  .route("/studio", studioRouter)
  .route("/studio/finance", studioFinanceRouter)
  .route("/studio/quotations", studioQuotationRouter)
  .route("/studio/tasks", studioTaskRouter)
  .route("/studio/requests", studioRequestRouter)
  .route("/studio/data", studioDataRouter)
  .route("/studio/landing-page", studioLandingRouter)
  .route("/studio/deliveries", studioDeliveryRouter)
  .route("/studio-public/d", deliveryPublicRouter)
  .route("/studio-public", studioPublicRouter)
  .route("/studio-invites", studioInviteRouter)
  .route("/verification", verificationRouter);

export type RoutesType = typeof routes;
