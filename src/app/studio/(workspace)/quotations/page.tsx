import { FileText, Plus } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { QuoteSettingsForm } from "@/components/studio/quote-settings-form";
import { listLimit, ShowMoreLink } from "@/components/studio/show-more-link";
import {
  EmptyState,
  LinkTabs,
  Pill,
  StudioPageHeader,
  TableShell,
  Td,
  Th,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import type { SearchParamsRecord } from "@/lib/search-params";
import {
  dateToKey,
  formatDay,
  formatInr,
  formatQuoteNumber,
  quotationStatusLabels,
  quotationStatusStyles,
  quotationTotals,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { studioQuotationDal } from "@/server/db/dal/studio-ops";
import { getStudioPageContext } from "@/server/services/studio";
import { getQuoteSettings, listQuotations } from "@/server/services/studio-ops";

export const metadata: Metadata = { title: "Quotations" };

export default async function StudioQuotationsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { studio } = await getStudioPageContext(await headers());
  const params = await searchParams;
  const tab = params.tab === "rates" ? "rates" : "quotations";
  const limit = listLimit(params);
  const [quotations, live, quotationCount] = await Promise.all([
    listQuotations(studio.id, undefined, limit),
    // Totals cover every open quote, not just the page shown.
    studioQuotationDal.listAwaiting(studio.id),
    studioQuotationDal.count(studio.id),
  ]);
  const today = todayKey();

  const awaiting = live.reduce((sum, q) => sum + quotationTotals(q).total, 0);

  const newButton = (
    <Button asChild>
      <Link href="/studio/quotations/new">
        <Plus />
        New quotation
      </Link>
    </Button>
  );

  return (
    <>
      <StudioPageHeader
        title="Quotations"
        subtitle={`${live.length} awaiting a reply · ${formatInr(awaiting)} on the table`}
        actions={newButton}
      />

      <LinkTabs
        tabs={[
          {
            label: "Quotations",
            href: "/studio/quotations",
            active: tab === "quotations",
            count: quotationCount,
          },
          {
            label: "Rates & defaults",
            href: "/studio/quotations?tab=rates",
            active: tab === "rates",
          },
        ]}
      />

      {tab === "rates" ? (
        <QuoteSettingsForm settings={getQuoteSettings(studio)} />
      ) : quotations.length === 0 ? (
        <EmptyState
          className="rounded-xl border border-dashed border-slate-300 bg-white"
          icon={FileText}
          title="No quotations yet"
          description="Build one from your rate card in a minute. Your client gets a link to accept or ask for changes from their phone."
          action={
            <>
              {newButton}
              <Button asChild variant="outline">
                <Link href="/studio/quotations?tab=rates">
                  Set up your rate card
                </Link>
              </Button>
            </>
          }
        />
      ) : (
        <TableShell>
          <thead>
            <tr>
              <Th>No.</Th>
              <Th>Quotation</Th>
              <Th>Event</Th>
              <Th className="text-right">Total</Th>
              <Th>Valid until</Th>
              <Th>Status</Th>
            </tr>
          </thead>
          <tbody>
            {quotations.map((quotation) => {
              const expired =
                quotation.status === "sent" &&
                dateToKey(quotation.validUntil) < today;
              return (
                <tr key={quotation.id} className="hover:bg-slate-50/60">
                  <Td className="font-mono text-xs text-muted-foreground">
                    {formatQuoteNumber(quotation.number)}
                  </Td>
                  <Td>
                    <Link
                      href={`/studio/quotations/${quotation.id}` as Route}
                      className="font-medium text-slate-950 hover:text-primary"
                    >
                      {quotation.title}
                    </Link>
                    <div className="text-xs text-muted-foreground">
                      {quotation.clientName}
                    </div>
                  </Td>
                  <Td className="text-muted-foreground">
                    {quotation.eventDate ? formatDay(quotation.eventDate) : "—"}
                  </Td>
                  <Td className="text-right font-medium tabular-nums">
                    {formatInr(quotationTotals(quotation).total)}
                  </Td>
                  <Td
                    className={cn(
                      "whitespace-nowrap",
                      expired ? "text-red-600" : "text-muted-foreground",
                    )}
                  >
                    {formatDay(quotation.validUntil)}
                    {expired && <div className="text-xs">Expired</div>}
                  </Td>
                  <Td>
                    <Pill className={quotationStatusStyles[quotation.status]}>
                      {quotationStatusLabels[quotation.status]}
                    </Pill>
                  </Td>
                </tr>
              );
            })}
          </tbody>
        </TableShell>
      )}
      {tab === "quotations" && (
        <ShowMoreLink
          pathname="/studio/quotations"
          params={params}
          limit={limit}
          shown={quotations.length}
        />
      )}
    </>
  );
}
