import type { NextRequest } from "next/server";
import { hasAdminPermission } from "@/lib/admin-permissions";
import {
  parseSalesSegment,
  parseSalesSort,
  SALES_SEGMENT_META,
} from "@/lib/sales-segments";
import { getAuthSession } from "@/server/auth/session";
import {
  filterSalesProspects,
  getSalesProspects,
  sortSalesProspects,
} from "@/server/services/admin-sales-segments";

/** Byte-order mark, so Excel opens the file as UTF-8. */
const BOM = String.fromCharCode(0xfeff);

const iso = (date: Date | null) =>
  date ? date.toISOString().slice(0, 10) : "";

function csvCell(value: string | number | boolean | null) {
  const text = value === null ? "" : String(value);
  // Leading =, +, - or @ would run as a formula in a spreadsheet.
  const safe =
    /^[=+\-@]/.test(text) && !/^\+\d+$/.test(text) ? `'${text}` : text;
  return /[",\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/**
 * One segment's outreach list as CSV, for WhatsApp broadcast batches and
 * call sheets. Contains phone numbers, so it needs photographer access.
 */
export async function GET(request: NextRequest) {
  const session = await getAuthSession({ headers: request.headers });
  if (
    !session?.user ||
    !hasAdminPermission(session.user.role, "photographer.view")
  ) {
    return new Response("Not found", { status: 404 });
  }

  const params = request.nextUrl.searchParams;
  const segment = parseSalesSegment(params.get("segment") ?? undefined);
  const rows = sortSalesProspects(
    filterSalesProspects(await getSalesProspects(), {
      segment,
      q: params.get("q") ?? undefined,
      city: params.get("city") ?? undefined,
    }),
    parseSalesSort(params.get("sort") ?? undefined),
  );

  const header = [
    "Segment",
    "Name",
    "Phone",
    "Phone source",
    "Email",
    "City",
    "Profile status",
    "Onboarding step",
    "Joined",
    "Why",
    "Views (90d)",
    "Visitors (90d)",
    "Call taps (90d)",
    "Email taps (90d)",
    "Stopped at sign-in (90d)",
    "Saves (90d)",
    "Enquiries (90d)",
    "Opened Studio",
    "Booking page live",
    "Booking page visits (90d)",
    "Booking page enquiries (90d)",
    "Enquiries added in Studio",
    "Quotations",
    "Projects",
    "Studio visits (90d)",
    "Last Studio activity",
    "Subscription",
    "Last active",
    "Profile link",
    "Admin link",
  ];

  const origin = request.nextUrl.origin;
  const label = SALES_SEGMENT_META[segment].label;
  const lines = rows.map((row) => [
    label,
    row.name,
    row.phone,
    row.phoneSource,
    row.email,
    row.city,
    row.status ?? "no profile",
    row.onboardingStep,
    iso(row.signedUpAt),
    row.reason,
    row.views,
    row.visitors,
    row.calls,
    row.emails,
    row.gated,
    row.saves,
    row.p4uEnquiries,
    row.openedStudio,
    row.bookingPageLive,
    row.bookingPageVisits,
    row.bookingPageEnquiries,
    row.manualEnquiries,
    row.quotations,
    row.projects,
    row.studioSessions,
    iso(row.lastStudioActivityAt),
    row.subscriptionStatus,
    iso(row.lastActiveAt),
    row.slug && row.isPublished ? `${origin}/p/${row.slug}` : "",
    row.photographerId
      ? `${origin}/admin/photographer/${row.photographerId}`
      : "",
  ]);

  const csv = [header, ...lines]
    .map((line) => line.map((cell) => csvCell(cell)).join(","))
    .join("\n");
  const date = new Date().toISOString().slice(0, 10);

  return new Response(`${BOM}${csv}\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="p4u-${segment}-segment-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
