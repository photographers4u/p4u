import { BellRing, ChevronLeft, ChevronRight } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { BroadcastComposer } from "@/components/admin/notifications/broadcast-composer";
import {
  CancelBroadcastButton,
  RefreshWhileSending,
} from "@/components/admin/notifications/broadcast-history-actions";
import { EmptyState } from "@/components/admin/ui/empty-state";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Button } from "@/components/ui/button";
import {
  getSearchParamFirstValue,
  type SearchParamsRecord,
} from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import {
  type AdminBroadcastListItem,
  countBroadcastAudience,
  listAdminBroadcasts,
} from "@/server/services/admin-broadcast";
import type { AdminBroadcastStatus } from "@/zod/schema/admin-broadcast";

export const metadata: Metadata = { title: "Notifications" };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 20;

const istFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

const STATUS: Record<AdminBroadcastStatus, { label: string; tone: string }> = {
  scheduled: { label: "Scheduled", tone: "bg-sky-50 text-sky-700" },
  sending: { label: "Sending", tone: "bg-amber-50 text-amber-700" },
  sent: { label: "Sent", tone: "bg-emerald-50 text-emerald-700" },
  cancelled: { label: "Cancelled", tone: "bg-slate-100 text-slate-600" },
  failed: { label: "Failed", tone: "bg-red-50 text-red-700" },
};

function whenLabel(broadcast: AdminBroadcastListItem) {
  switch (broadcast.status) {
    case "scheduled":
      return `For ${istFormatter.format(broadcast.sendAt)}`;
    case "sent":
      return `Sent ${istFormatter.format(broadcast.sentAt ?? broadcast.sendAt)}`;
    case "cancelled":
      return `Was for ${istFormatter.format(broadcast.sendAt)}`;
    default:
      return `Started ${istFormatter.format(broadcast.sendAt)}`;
  }
}

export default async function AdminNotificationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "notifications.send",
  });
  const requestedPage = Number(
    getSearchParamFirstValue((await searchParams).page),
  );
  const page =
    Number.isInteger(requestedPage) && requestedPage > 0 ? requestedPage : 1;
  const [history, audienceSize] = await Promise.all([
    listAdminBroadcasts({ page, limit: PAGE_SIZE }),
    countBroadcastAudience(),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Notifications"
        description="Send an announcement to one user or to everyone. It appears in the bell on the website and in the app, and as a push on their phones and browsers."
      />

      <BroadcastComposer audienceSize={audienceSize} />

      <section className="space-y-3">
        <h2 className="text-lg font-semibold text-slate-950">History</h2>
        <RefreshWhileSending
          active={history.broadcasts.some((item) => item.status === "sending")}
        />
        {history.broadcasts.length === 0 ? (
          <EmptyState
            icon={BellRing}
            title="Nothing sent yet"
            description="Notifications you send or schedule show up here."
          />
        ) : (
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Notification</th>
                  <th className="px-4 py-2.5">Audience</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">When (IST)</th>
                  <th className="px-4 py-2.5 text-right">Delivered</th>
                  <th className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {history.broadcasts.map((item) => (
                  <tr key={item.id} className="align-top">
                    <td className="max-w-sm px-4 py-3">
                      <div className="font-medium text-slate-950">
                        {item.title}
                      </div>
                      <div className="line-clamp-2 text-xs text-slate-500">
                        {item.body}
                      </div>
                      {item.link ? (
                        <div className="mt-0.5 truncate font-mono text-[11px] text-slate-400">
                          {item.link}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      {item.audience.kind === "all" ? (
                        <span className="font-medium text-slate-950">
                          All users
                        </span>
                      ) : item.recipient ? (
                        <>
                          <div className="font-medium text-slate-950">
                            {item.recipient.name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {item.recipient.email}
                          </div>
                        </>
                      ) : (
                        <span className="text-slate-500">Deleted user</span>
                      )}
                      {item.createdByName ? (
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          by {item.createdByName}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
                          STATUS[item.status].tone,
                        )}
                      >
                        {STATUS[item.status].label}
                      </span>
                      {item.error ? (
                        <div className="mt-1 max-w-48 text-xs text-red-600">
                          {item.error}
                        </div>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-slate-600">
                      {whenLabel(item)}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap tabular-nums text-slate-600">
                      {item.status === "scheduled" ||
                      item.status === "cancelled" ? (
                        "—"
                      ) : (
                        <>
                          <div>
                            {item.counts.notified.toLocaleString("en-IN")} /{" "}
                            {item.counts.recipients.toLocaleString("en-IN")}{" "}
                            in-app
                          </div>
                          <div className="text-xs text-slate-400">
                            {item.counts.pushed.toLocaleString("en-IN")} pushes
                          </div>
                        </>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {item.status === "scheduled" ? (
                        <CancelBroadcastButton id={item.id} />
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {history.totalPages > 1 ? (
          <div className="flex items-center justify-end gap-2 text-sm text-slate-500">
            <span>
              Page {history.page} of {history.totalPages}
            </span>
            <Button
              asChild={history.page > 1}
              variant="outline"
              size="icon"
              disabled={history.page <= 1}
            >
              {history.page > 1 ? (
                <Link
                  href={
                    `/admin/notifications?page=${history.page - 1}` as Route
                  }
                  aria-label="Newer"
                >
                  <ChevronLeft />
                </Link>
              ) : (
                <ChevronLeft />
              )}
            </Button>
            <Button
              asChild={history.page < history.totalPages}
              variant="outline"
              size="icon"
              disabled={history.page >= history.totalPages}
            >
              {history.page < history.totalPages ? (
                <Link
                  href={
                    `/admin/notifications?page=${history.page + 1}` as Route
                  }
                  aria-label="Older"
                >
                  <ChevronRight />
                </Link>
              ) : (
                <ChevronRight />
              )}
            </Button>
          </div>
        ) : null}
      </section>
    </div>
  );
}
