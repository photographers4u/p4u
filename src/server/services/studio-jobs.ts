import { runBillingReconcile } from "@/server/services/billing";
import "server-only";

import { env } from "@/lib/env";
import { dateKeyToDate, todayKey } from "@/lib/studio";
import { collections } from "@/server/db";
import { runDueBroadcasts } from "@/server/services/admin-broadcast";
import { runRankScores } from "@/server/services/photographer-ranking";
import { runReviewRequests } from "@/server/services/reviews";
import { runInvoiceReminders } from "@/server/services/studio-invoices";
import { notifyStudioOwner } from "@/server/services/studio-notify";

/**
 * Scheduled jobs, run by Cloud Scheduler calling /api/internal/cron/<job>.
 * Each job is idempotent per period (a retried or doubled call doesn't send
 * twice), so the scheduler's at-least-once delivery is safe.
 */

const OPEN_STATUSES = ["new", "proposal_sent", "following_up"];

function studioUrl(path: string) {
  return `${env.NEXT_PUBLIC_BASE_URL.replace(/\/$/, "")}${path}`;
}

/**
 * Morning email to each studio with follow-ups due today or
 * overdue. Run once a day around 8:30 IST.
 */
export async function runFollowUpDigest() {
  const today = todayKey();
  const tomorrow = dateKeyToDate(today);
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
  const start = dateKeyToDate(today);

  const rows = await collections.studioEnquiry
    .aggregate<{ _id: string; today: number; overdue: number }>([
      {
        $match: {
          status: { $in: OPEN_STATUSES },
          "followUps.status": "scheduled",
        },
      },
      { $unwind: "$followUps" },
      {
        $match: {
          "followUps.status": "scheduled",
          "followUps.dueAt": { $lt: tomorrow },
        },
      },
      {
        $group: {
          _id: "$studioId",
          today: {
            $sum: { $cond: [{ $gte: ["$followUps.dueAt", start] }, 1, 0] },
          },
          overdue: {
            $sum: { $cond: [{ $lt: ["$followUps.dueAt", start] }, 1, 0] },
          },
        },
      },
    ])
    .toArray();

  let sent = 0;
  for (const row of rows) {
    // Claim today's digest for this studio; a retried run skips it.
    const claimed = await collections.studio.updateOne(
      { _id: row._id, "jobs.followUpDigest": { $ne: today } },
      { $set: { "jobs.followUpDigest": today } },
    );
    if (claimed.modifiedCount === 0) continue;

    const total = row.today + row.overdue;
    await notifyStudioOwner(
      row._id,
      {
        type: "follow_up_digest",
        title: `${total} follow-up${total === 1 ? "" : "s"} to do today`,
        body:
          row.overdue > 0
            ? `${row.today} due today, ${row.overdue} overdue`
            : `${row.today} due today`,
        link: "/studio/follow-ups",
      },
      {
        email: {
          subject: `${total} follow-up${total === 1 ? "" : "s"} today`,
          preview: `${row.today} due today, ${row.overdue} overdue`,
          heading: "Your follow-ups for today",
          lines: [
            `${row.today} due today and ${row.overdue} overdue.`,
            "A quick call or WhatsApp now keeps these leads warm.",
          ],
          cta: {
            label: "Open follow-ups",
            url: studioUrl("/studio/follow-ups"),
          },
        },
      },
    );
    sent += 1;
  }
  return { studios: rows.length, sent };
}

/** How long a new lead may sit untouched before the studio is nudged. */
const NUDGE_AFTER_MS = 24 * 60 * 60 * 1000;
/** Don't nudge about leads older than this (avoids a backlog blast). */
const NUDGE_WINDOW_MS = 72 * 60 * 60 * 1000;

/**
 * Nudges studios about enquiries still "new" a day after they arrived,
 * once per enquiry. Run hourly.
 */
export async function runUnansweredLeadNudges() {
  const now = Date.now();
  const leads = await collections.studioEnquiry
    .find(
      {
        status: "new",
        channel: { $in: ["p4u_profile", "landing_page", "p4u_call"] },
        createdAt: {
          $lte: new Date(now - NUDGE_AFTER_MS),
          $gte: new Date(now - NUDGE_WINDOW_MS),
        },
        nudgedAt: { $in: [null] },
      },
      { projection: { studioId: 1, name: 1 } },
    )
    .limit(500)
    .toArray();

  let sent = 0;
  for (const lead of leads) {
    const claimed = await collections.studioEnquiry.updateOne(
      { _id: lead._id, nudgedAt: { $in: [null] } },
      { $set: { nudgedAt: new Date() } },
    );
    if (claimed.modifiedCount === 0) continue;

    await notifyStudioOwner(
      lead.studioId,
      {
        type: "enquiry_received",
        title: `${lead.name} is still waiting for a reply`,
        body: "This enquiry came in over a day ago.",
        link: "/studio/enquiries",
      },
      {
        email: {
          subject: `${lead.name} is still waiting for your reply`,
          preview: "An enquiry from yesterday hasn't been answered",
          heading: "An enquiry is waiting",
          lines: [
            `${lead.name} sent you an enquiry over a day ago and hasn't heard back yet.`,
            "Most clients book whoever replies first.",
          ],
          cta: { label: "Reply now", url: studioUrl("/studio/enquiries") },
        },
      },
    );
    sent += 1;
  }
  return { candidates: leads.length, sent };
}

export const CRON_JOBS = {
  "followup-digest": runFollowUpDigest,
  "lead-nudges": runUnansweredLeadNudges,
  "invoice-reminders": runInvoiceReminders,
  "review-requests": runReviewRequests,
  "rank-scores": runRankScores,
  "billing-reconcile": runBillingReconcile,
  broadcasts: runDueBroadcasts,
} as const;

export type CronJob = keyof typeof CRON_JOBS;
