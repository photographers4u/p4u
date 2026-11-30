import {
  Activity,
  Ban,
  MailCheck,
  PhoneCall,
  Search,
  Users,
} from "lucide-react";
import type { Metadata, Route } from "next";
import Link from "next/link";
import { StatTile } from "@/components/admin/dashboard/stat-tile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  formatCount,
  formatDate,
  formatLastActive,
  formatRate,
} from "@/lib/admin-analytics-format";
import { getAdminPhotographerStatusFilterLabel } from "@/lib/admin-photographer-list";
import {
  getSearchParamFirstValue,
  type SearchParamsRecord,
} from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAdminUserDirectory } from "@/server/services/admin-analytics";
import type { PhotographerWorkflowStatus } from "@/zod/schema/photographer";

export const metadata: Metadata = { title: "Users" };

const ROLE_FILTERS = [
  { value: "all", label: "All roles" },
  { value: "user", label: "Clients" },
  { value: "photographer", label: "Photographers" },
  { value: "admin", label: "Admins" },
  { value: "sales", label: "Sales" },
] as const;

const ROLE_LABELS: Record<string, string> = {
  user: "Client",
  photographer: "Photographer",
  admin: "Admin",
  sales: "Sales",
};

function buildHref({
  q,
  role,
  page,
}: {
  q: string;
  role: string;
  page: number;
}) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (role !== "all") params.set("role", role);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return (query ? `/admin/users?${query}` : "/admin/users") as Route;
}

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const params = await searchParams;
  const q = (getSearchParamFirstValue(params.q) ?? "").trim().slice(0, 100);
  const roleParam = getSearchParamFirstValue(params.role) ?? "all";
  const role = ROLE_FILTERS.some((filter) => filter.value === roleParam)
    ? roleParam
    : "all";
  const requestedPage = Number.parseInt(
    getSearchParamFirstValue(params.page) ?? "1",
    10,
  );
  const directory = await getAdminUserDirectory({
    query: q,
    role,
    page:
      Number.isFinite(requestedPage) && requestedPage > 0 ? requestedPage : 1,
  });
  const { stats } = directory;

  const firstRow =
    directory.total === 0 ? 0 : (directory.page - 1) * directory.pageSize + 1;
  const lastRow =
    directory.total === 0 ? 0 : firstRow + directory.rows.length - 1;

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-xl font-semibold text-slate-950">Users</h1>
        <p className="mt-1 text-sm text-slate-500">
          Every account on Photographers4U, with what each person has done.
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <StatTile
          icon={Users}
          label="Accounts"
          value={formatCount(stats.total)}
        />
        <StatTile
          icon={Activity}
          label={`Active in ${directory.activeUserDays} days`}
          value={formatCount(stats.activeRecently)}
          subtext={`${formatRate(stats.total > 0 ? stats.activeRecently / stats.total : null)} of accounts`}
          tone="highlight"
        />
        <StatTile
          icon={MailCheck}
          label="Email verified"
          value={formatRate(
            stats.total > 0 ? stats.emailVerified / stats.total : null,
          )}
          subtext={`${formatCount(stats.emailVerified)} accounts`}
        />
        <StatTile
          icon={PhoneCall}
          label="Phone verified"
          value={formatRate(
            stats.total > 0 ? stats.phoneVerified / stats.total : null,
          )}
          subtext={`${formatCount(stats.phoneVerified)} accounts`}
        />
        <StatTile icon={Ban} label="Banned" value={formatCount(stats.banned)} />
      </section>

      <Card className="rounded-lg border-slate-200 text-slate-950 shadow-sm">
        <CardContent className="space-y-4">
          <form
            action="/admin/users"
            className="flex flex-col gap-3 sm:flex-row sm:items-center"
          >
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400"
                aria-hidden
              />
              <Input
                name="q"
                defaultValue={q}
                placeholder="Search name, email or phone"
                className="pl-9"
                aria-label="Search users"
              />
            </div>
            <select
              name="role"
              defaultValue={role}
              aria-label="Filter by role"
              className="h-9 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs"
            >
              {ROLE_FILTERS.map((filter) => (
                <option key={filter.value} value={filter.value}>
                  {filter.label}
                </option>
              ))}
            </select>
            <Button type="submit">Search</Button>
            {q || role !== "all" ? (
              <Button variant="ghost" asChild>
                <Link href="/admin/users">Clear</Link>
              </Button>
            ) : null}
          </form>

          <p className="text-sm text-slate-500">
            {directory.total === 0
              ? "No users match"
              : `Showing ${formatCount(firstRow)}–${formatCount(lastRow)} of ${formatCount(directory.total)}`}
          </p>

          {directory.rows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[880px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                    <th className="pb-2 font-medium">User</th>
                    <th className="pb-2 font-medium">Role</th>
                    <th className="pb-2 font-medium">On P4U</th>
                    <th className="pb-2 text-right font-medium">Saves</th>
                    <th className="pb-2 text-right font-medium">Contacts</th>
                    <th className="pb-2 font-medium">Signed up</th>
                    <th className="pb-2 font-medium">Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {directory.rows.map((row) => (
                    <tr
                      key={row.id}
                      className={cn(
                        "border-b border-slate-100 align-top last:border-0",
                        row.banned && "bg-rose-50/50",
                      )}
                    >
                      <td className="py-3 pr-3">
                        <p className="font-medium">
                          {row.name}
                          {row.banned ? (
                            <Badge variant="destructive" className="ml-2">
                              Banned
                            </Badge>
                          ) : null}
                        </p>
                        <p className="text-xs text-slate-500">
                          {row.email}
                          {row.emailVerified ? (
                            <span className="ml-1 text-emerald-600">✓</span>
                          ) : null}
                        </p>
                        {row.phoneNumber ? (
                          <p className="text-xs text-slate-500">
                            {row.phoneNumber}
                            {row.phoneVerified ? (
                              <span className="ml-1 text-emerald-600">✓</span>
                            ) : null}
                          </p>
                        ) : null}
                      </td>
                      <td className="py-3 pr-3">
                        <Badge variant="outline">
                          {ROLE_LABELS[row.role] ?? row.role}
                        </Badge>
                      </td>
                      <td className="space-y-1 py-3 pr-3">
                        {row.photographer ? (
                          <Link
                            href={
                              `/admin/photographer/${row.photographer.id}` as Route
                            }
                            className="block text-xs font-medium text-primary hover:underline"
                          >
                            Photographer profile ·{" "}
                            {row.photographer.status
                              ? getAdminPhotographerStatusFilterLabel(
                                  row.photographer
                                    .status as PhotographerWorkflowStatus,
                                )
                              : "Draft"}
                          </Link>
                        ) : null}
                        {row.studio ? (
                          <p className="text-xs text-slate-600">
                            Studio · {row.studio.name}
                          </p>
                        ) : null}
                        {!row.photographer && !row.studio ? (
                          <span className="text-xs text-slate-400">—</span>
                        ) : null}
                      </td>
                      <td className="py-3 text-right tabular-nums">
                        {formatCount(row.bookmarks)}
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums">
                        {formatCount(row.contacts)}
                      </td>
                      <td className="py-3 pr-3 whitespace-nowrap text-slate-500">
                        {formatDate(row.createdAt)}
                      </td>
                      <td className="py-3 whitespace-nowrap text-slate-500">
                        {formatLastActive(row.lastActive)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {directory.totalPages > 1 ? (
            <nav
              className="flex items-center justify-between gap-3 pt-2"
              aria-label="Pagination"
            >
              <Button
                variant="outline"
                size="sm"
                asChild
                disabled={directory.page <= 1}
              >
                <Link
                  href={buildHref({ q, role, page: directory.page - 1 })}
                  aria-disabled={directory.page <= 1}
                  className={cn(
                    directory.page <= 1 && "pointer-events-none opacity-50",
                  )}
                >
                  Previous
                </Link>
              </Button>
              <span className="text-sm text-slate-500">
                Page {directory.page} of {directory.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                asChild
                disabled={directory.page >= directory.totalPages}
              >
                <Link
                  href={buildHref({ q, role, page: directory.page + 1 })}
                  aria-disabled={directory.page >= directory.totalPages}
                  className={cn(
                    directory.page >= directory.totalPages &&
                      "pointer-events-none opacity-50",
                  )}
                >
                  Next
                </Link>
              </Button>
            </nav>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
