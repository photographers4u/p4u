import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Clock,
  Receipt,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { DeleteTransactionButton } from "@/components/studio/delete-transaction-button";
import { listLimit, ShowMoreLink } from "@/components/studio/show-more-link";
import {
  EmptyState,
  LinkTabs,
  Pill,
  StatCard,
  StudioCard,
  StudioPageHeader,
  TableShell,
  Td,
  Th,
} from "@/components/studio/studio-ui";
import { TransactionActions } from "@/components/studio/transaction-sheet";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  expenseCategoryLabels,
  formatDay,
  formatInr,
  paymentModeLabels,
  projectStatusLabels,
  transactionKindLabels,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { getStudioPageContext, listMembers } from "@/server/services/studio";
import {
  getFinanceOverview,
  listTransactions,
} from "@/server/services/studio-ops";
import { transactionKindValues } from "@/zod/schema/studio";

export const metadata: Metadata = { title: "Finances" };

const kindStyles = {
  payment: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  expense: "bg-red-50 text-red-700 ring-red-600/15",
  payout: "bg-violet-50 text-violet-700 ring-violet-600/15",
} as const;

export default async function StudioFinancesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { user, studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const tab = params.tab === "transactions" ? "transactions" : "projects";
  const kind = transactionKindValues.find((value) => value === params.kind);
  const limit = listLimit(params);

  const [overview, members, transactions] = await Promise.all([
    getFinanceOverview(studio),
    listMembers(user.id),
    tab === "transactions"
      ? listTransactions(studio.id, { kind, limit })
      : Promise.resolve([]),
  ]);
  const projectOptions = overview.projects
    .filter((p) => p.status !== "archived")
    .map(({ id, name }) => ({ id, name }));
  const memberOptions = members.map(({ id, name }) => ({ id, name }));
  const projectName = new Map(overview.projects.map((p) => [p.id, p.name]));
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const { totals } = overview;

  return (
    <>
      <StudioPageHeader
        title="Finances"
        subtitle="Client payments, crew payouts and expenses across every project."
        actions={
          <TransactionActions
            projects={projectOptions}
            members={memberOptions}
            modes={studio.paymentSettings?.modes}
          />
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatCard
          icon={ArrowDownLeft}
          label="Received"
          value={formatInr(totals.received)}
          tone="success"
        />
        <StatCard
          icon={Clock}
          label="Balance due"
          value={formatInr(totals.balanceDue)}
          hint="Package value not yet collected"
          tone="warning"
        />
        <StatCard
          icon={Users}
          label="Crew payouts"
          value={formatInr(totals.payouts)}
          tone="primary"
        />
        <StatCard
          icon={Receipt}
          label="Expenses"
          value={formatInr(totals.expenses)}
        />
        <StatCard
          icon={TrendingUp}
          label="Net profit"
          value={
            <span
              className={totals.net < 0 ? "text-red-600" : "text-emerald-600"}
            >
              {formatInr(totals.net)}
            </span>
          }
          hint="Received − payouts − expenses"
        />
      </div>

      <LinkTabs
        tabs={[
          {
            label: "By project",
            href: "/studio/finances",
            active: tab === "projects",
          },
          {
            label: "All transactions",
            href: "/studio/finances?tab=transactions",
            active: tab === "transactions" && !kind,
          },
          ...transactionKindValues.map((value) => ({
            label: `${transactionKindLabels[value]}s`,
            href: `/studio/finances?tab=transactions&kind=${value}`,
            active: tab === "transactions" && kind === value,
          })),
        ]}
      />

      {tab === "projects" &&
        (overview.projects.length === 0 ? (
          <EmptyState
            className="rounded-xl border border-dashed border-slate-300 bg-white"
            icon={Wallet}
            title="No projects yet"
            description="Once you book projects, their payments and costs roll up here."
          />
        ) : (
          <div className="space-y-2">
            {overview.projects.map((project) => (
              <Link
                key={project.id}
                href={`/studio/projects/${project.id}` as Route}
                className="block"
              >
                <StudioCard className="flex flex-wrap items-center gap-x-8 gap-y-3 px-5 py-4 transition-colors hover:border-slate-300">
                  <div className="min-w-48 flex-1">
                    <p className="font-medium text-slate-950">{project.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {project.clientName} ·{" "}
                      {projectStatusLabels[project.status]}
                    </p>
                  </div>
                  {[
                    { label: "Value", value: project.value, tone: "" },
                    {
                      label: "Received",
                      value: project.received,
                      tone: "text-emerald-600",
                    },
                    {
                      label: "Balance",
                      value: project.balance,
                      tone: project.balance > 0 ? "text-amber-600" : "",
                    },
                    {
                      label: "Net",
                      value: project.net,
                      tone: project.net < 0 ? "text-red-600" : "text-slate-950",
                    },
                  ].map((cell) => (
                    <div key={cell.label} className="w-24 text-right">
                      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        {cell.label}
                      </p>
                      <p
                        className={cn(
                          "text-sm font-semibold tabular-nums",
                          cell.tone,
                        )}
                      >
                        {formatInr(cell.value)}
                      </p>
                    </div>
                  ))}
                  <ChevronRight className="size-4 text-muted-foreground" />
                </StudioCard>
              </Link>
            ))}
            {(overview.company.expenses > 0 ||
              overview.company.payouts > 0) && (
              <StudioCard className="flex items-center justify-between px-5 py-4">
                <div>
                  <p className="font-medium">General studio costs</p>
                  <p className="text-xs text-muted-foreground">
                    Expenses and payouts not tied to a project
                  </p>
                </div>
                <p className="text-sm font-semibold text-red-600 tabular-nums">
                  {formatInr(
                    overview.company.expenses + overview.company.payouts,
                  )}
                </p>
              </StudioCard>
            )}
          </div>
        ))}

      {tab === "transactions" &&
        (transactions.length === 0 ? (
          <EmptyState
            className="rounded-xl border border-dashed border-slate-300 bg-white"
            icon={Receipt}
            title="Nothing recorded yet"
            description="Record payments as they come in and costs as you spend, and your profit works itself out."
          />
        ) : (
          <TableShell>
            <thead>
              <tr>
                <Th>Date</Th>
                <Th>Type</Th>
                <Th>Details</Th>
                <Th>Via</Th>
                <Th className="text-right">Amount</Th>
                <Th className="w-12" />
              </tr>
            </thead>
            <tbody>
              {transactions.map((row) => {
                const isIn = row.kind === "payment";
                return (
                  <tr key={row.id} className="hover:bg-slate-50/60">
                    <Td className="whitespace-nowrap text-muted-foreground">
                      {formatDay(row.date)}
                    </Td>
                    <Td>
                      <Pill className={kindStyles[row.kind]}>
                        {transactionKindLabels[row.kind]}
                      </Pill>
                    </Td>
                    <Td>
                      <div className="font-medium text-slate-950">
                        {row.kind === "payout"
                          ? (memberName.get(row.memberId ?? "") ?? "Removed")
                          : row.projectId
                            ? (projectName.get(row.projectId) ?? "—")
                            : "General"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {[
                          row.kind === "payout" &&
                            row.projectId &&
                            projectName.get(row.projectId),
                          row.category && expenseCategoryLabels[row.category],
                          row.description,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    </Td>
                    <Td className="text-muted-foreground">
                      {paymentModeLabels[row.mode]}
                    </Td>
                    <Td
                      className={cn(
                        "text-right font-semibold tabular-nums",
                        isIn ? "text-emerald-600" : "text-slate-950",
                      )}
                    >
                      <span className="inline-flex items-center gap-1">
                        {isIn ? (
                          <ArrowDownLeft className="size-3.5" />
                        ) : (
                          <ArrowUpRight className="size-3.5 text-red-500" />
                        )}
                        {formatInr(row.amount)}
                      </span>
                    </Td>
                    <Td>
                      <DeleteTransactionButton id={row.id} />
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableShell>
        ))}
      {tab === "transactions" && (
        <ShowMoreLink
          pathname="/studio/finances"
          params={params}
          limit={limit}
          shown={transactions.length}
        />
      )}
    </>
  );
}
