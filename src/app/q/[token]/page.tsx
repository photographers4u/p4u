import { CalendarDays, Download, MapPin, Phone } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PublicQuoteResponse } from "@/components/studio/public-quote-response";
import { Button } from "@/components/ui/button";
import {
  dateToKey,
  formatDay,
  formatInr,
  formatQuoteNumber,
  quotationStatusLabels,
  quotationTotals,
  STUDIO_NAME,
  shootTypeLabels,
  todayKey,
} from "@/lib/studio";
import { cn } from "@/lib/utils";
import { getPublicQuotation } from "@/server/services/studio-ops";

export const metadata: Metadata = {
  title: "Your quotation",
  robots: { index: false, follow: false },
};

export default async function PublicQuotationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const data = /^[a-z0-9]{24}$/.test(token)
    ? await getPublicQuotation(token)
    : null;

  if (!data) notFound();

  const { quotation, studio } = data;
  const totals = quotationTotals(quotation);
  const expired = dateToKey(quotation.validUntil) < todayKey();
  const canRespond =
    (quotation.status === "sent" || quotation.status === "changes_requested") &&
    !expired;

  return (
    <main data-studio className="min-h-svh bg-white px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-2xl space-y-8">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-primary">
              Quotation · {formatQuoteNumber(quotation.number)}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">
              {quotation.title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Prepared for {quotation.clientName} by{" "}
              <span className="font-medium text-foreground">{studio.name}</span>
            </p>
          </div>
          <Button asChild variant="outline" size="sm" className="shrink-0">
            <a href={`/api/studio-public/quotes/${token}/pdf?download=1`}>
              <Download />
              PDF
            </a>
          </Button>
        </header>

        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
          <span>{shootTypeLabels[quotation.shootType]}</span>
          {quotation.eventDate && (
            <span className="flex items-center gap-1.5">
              <CalendarDays className="size-4" />
              {formatDay(quotation.eventDate, "long")}
            </span>
          )}
          {quotation.venue && (
            <span className="flex items-center gap-1.5">
              <MapPin className="size-4" />
              {quotation.venue}
            </span>
          )}
        </div>

        <section className="overflow-hidden rounded-xl border border-slate-200">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-medium">Item</th>
                <th className="px-4 py-3 text-right font-medium">Qty</th>
                <th className="px-4 py-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {quotation.items.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3">{item.description}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {formatInr(item.quantity * item.unitPrice)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="space-y-1.5 border-t border-slate-200 bg-slate-50/60 px-4 py-4 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="tabular-nums">{formatInr(totals.subtotal)}</dd>
            </div>
            {totals.discount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <dt>Discount</dt>
                <dd className="tabular-nums">−{formatInr(totals.discount)}</dd>
              </div>
            )}
            {totals.tax > 0 && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  GST ({quotation.taxPercent}%)
                </dt>
                <dd className="tabular-nums">{formatInr(totals.tax)}</dd>
              </div>
            )}
            <div className="flex justify-between pt-2 text-lg font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatInr(totals.total)}</dd>
            </div>
          </dl>
        </section>

        {quotation.paymentPolicy && (
          <section>
            <h2 className="text-sm font-semibold">Payment</h2>
            <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
              {quotation.paymentPolicy}
            </p>
          </section>
        )}
        {quotation.terms && (
          <section>
            <h2 className="text-sm font-semibold">Terms & conditions</h2>
            <p className="mt-1 whitespace-pre-line text-sm text-muted-foreground">
              {quotation.terms}
            </p>
          </section>
        )}

        <section className="rounded-xl border border-slate-200 p-5">
          {canRespond ? (
            <>
              <p className="mb-4 text-sm text-muted-foreground">
                Valid until {formatDay(quotation.validUntil, "long")}.
              </p>
              <PublicQuoteResponse token={token} />
            </>
          ) : (
            <div className="text-center">
              <p
                className={cn(
                  "text-base font-semibold",
                  quotation.status === "accepted" && "text-emerald-600",
                )}
              >
                {quotation.status === "superseded"
                  ? "This quotation has been replaced"
                  : expired && quotation.status === "sent"
                    ? "This quotation has expired"
                    : quotation.status === "accepted"
                      ? "You've accepted this quotation 🎉"
                      : quotationStatusLabels[quotation.status]}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {quotation.status === "superseded"
                  ? `${studio.name} has sent you an updated quote. Please use the latest link they shared.`
                  : `${studio.name} will be in touch about next steps.`}
              </p>
            </div>
          )}
          {studio.phone && (
            <a
              href={`tel:${studio.phone}`}
              className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground hover:text-foreground"
            >
              <Phone className="size-4" />
              Questions? Call {studio.phone}
            </a>
          )}
        </section>

        <p className="text-center text-xs text-muted-foreground">
          Sent with {STUDIO_NAME} by Photographers4U
        </p>
      </div>
    </main>
  );
}
