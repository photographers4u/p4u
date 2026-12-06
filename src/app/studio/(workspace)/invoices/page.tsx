import { ReceiptIndianRupee } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { InvoiceList } from "@/components/studio/project-invoices";
import { listLimit, ShowMoreLink } from "@/components/studio/show-more-link";
import {
  EmptyState,
  LinkTabs,
  StudioCard,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  DEFAULT_INVOICE_SETTINGS,
  DEFAULT_PAYMENT_MODES,
  formatInr,
} from "@/lib/studio";
import { hasPaymentDetails } from "@/lib/studio-invoice";
import { collections } from "@/server/db";
import { getStudioPageContext } from "@/server/services/studio";
import {
  getInvoiceSummary,
  listInvoices,
} from "@/server/services/studio-invoices";

export const metadata: Metadata = { title: "Invoices" };

const FILTERS = [
  { value: "all", label: "All" },
  { value: "unpaid", label: "Unpaid" },
  { value: "overdue", label: "Overdue" },
  { value: "paid", label: "Paid" },
  { value: "draft", label: "Drafts" },
] as const;

type Filter = (typeof FILTERS)[number]["value"];

export default async function StudioInvoicesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const filter: Filter =
    FILTERS.find((f) => f.value === params.status)?.value ?? "all";
  const limit = listLimit(params);
  const [invoices, summary] = await Promise.all([
    listInvoices(studio.id, {
      status: filter === "all" ? undefined : filter,
      limit,
    }),
    getInvoiceSummary(studio.id),
  ]);
  const projectIds = [...new Set(invoices.map((row) => row.projectId))];
  const projects = projectIds.length
    ? await collections.studioProject
        .find(
          { _id: { $in: projectIds }, studioId: studio.id },
          { projection: { name: 1 } },
        )
        .toArray()
    : [];
  const projectNames = Object.fromEntries(projects.map((p) => [p._id, p.name]));
  const settings = studio.invoiceSettings ?? DEFAULT_INVOICE_SETTINGS;

  return (
    <>
      <StudioPageHeader
        title="Invoices"
        subtitle={`${formatInr(summary.outstanding)} to collect across ${summary.openCount} invoice${summary.openCount === 1 ? "" : "s"}`}
      />

      {!hasPaymentDetails(settings) && (
        <StudioCard className="flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50 p-4">
          <p className="text-sm text-amber-900">
            Add your UPI ID, QR or bank details so clients can pay your
            invoices.
          </p>
          <Button asChild size="sm">
            <Link href="/studio/settings?tab=payments#get-paid">
              Set up payments
            </Link>
          </Button>
        </StudioCard>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Outstanding" value={formatInr(summary.outstanding)} />
        <Stat
          label={`Overdue${summary.overdueCount ? ` (${summary.overdueCount})` : ""}`}
          value={formatInr(summary.overdue)}
          tone={summary.overdue > 0 ? "text-red-600" : undefined}
        />
        <Stat label="Open invoices" value={String(summary.openCount)} />
      </div>

      <LinkTabs
        tabs={FILTERS.map((f) => ({
          label: f.label,
          href:
            f.value === "all"
              ? "/studio/invoices"
              : `/studio/invoices?status=${f.value}`,
          active: f.value === filter,
        }))}
      />

      <div>
        <InvoiceList
          invoices={invoices}
          studioName={studio.name}
          paymentModes={studio.paymentSettings?.modes ?? DEFAULT_PAYMENT_MODES}
          projectNames={projectNames}
          empty={
            <EmptyState
              className="mt-3 rounded-xl border border-dashed border-slate-300 bg-white"
              icon={ReceiptIndianRupee}
              title={filter === "all" ? "No invoices yet" : "Nothing here"}
              description="Open a project's Payments tab and tap Invoice on an instalment. Your client gets a link with a UPI QR and a PDF."
              action={
                <Button asChild variant="outline">
                  <Link href="/studio/projects">Go to projects</Link>
                </Button>
              }
            />
          }
        />
        <ShowMoreLink
          pathname="/studio/invoices"
          params={params}
          limit={limit}
          shown={invoices.length}
        />
      </div>
    </>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p
        className={`mt-1 text-lg font-semibold tabular-nums ${tone ?? "text-slate-950"}`}
      >
        {value}
      </p>
    </div>
  );
}
