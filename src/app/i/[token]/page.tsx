import { Download, Phone } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import {
  InvoicePaidClaim,
  UpiPayButtons,
} from "@/components/studio/public-invoice-actions";
import { Button } from "@/components/ui/button";
import {
  formatDay,
  formatInr,
  paymentModeLabels,
  STUDIO_NAME,
} from "@/lib/studio";
import {
  amountInWords,
  invoiceStatusLabels,
  invoiceStatusStyles,
  invoiceTotals,
  upiPayLink,
} from "@/lib/studio-invoice";
import { cn } from "@/lib/utils";
import { getPublicInvoice } from "@/server/services/studio-invoices";

export const metadata: Metadata = {
  title: "Your invoice",
  robots: { index: false, follow: false },
};

export default async function PublicInvoicePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const data = /^[a-z0-9]{24}$/.test(token)
    ? await getPublicInvoice(token)
    : null;
  if (!data) notFound();

  const { invoice, studio } = data;
  const totals = invoiceTotals(invoice.items, invoice.taxPercent);
  const payable = invoice.balance > 0 && invoice.displayStatus !== "void";
  const upiLink =
    payable && studio.upiId
      ? upiPayLink({
          upiId: studio.upiId,
          payeeName: studio.upiName ?? studio.name,
          amount: invoice.balance,
          note: invoice.displayNumber,
        })
      : null;
  const qrSvg =
    upiLink && !studio.upiQrUrl
      ? await QRCode.toString(upiLink, { type: "svg", margin: 1, width: 220 })
      : null;
  const pdfHref = `/api/studio-public/invoices/${token}/pdf`;

  return (
    <main data-studio className="min-h-svh bg-slate-50 px-4 py-8 sm:py-14">
      <div className="mx-auto max-w-2xl space-y-5">
        <header className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-primary">
              Invoice · {invoice.displayNumber}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {invoice.title}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              For {invoice.clientName} from{" "}
              <span className="font-medium text-foreground">{studio.name}</span>
            </p>
          </div>
          <span
            className={cn(
              "shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold",
              invoiceStatusStyles[invoice.displayStatus],
            )}
          >
            {invoiceStatusLabels[invoice.displayStatus]}
          </span>
        </header>

        {/* What's due, and how to pay it */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-sm text-muted-foreground">
                {invoice.displayStatus === "void"
                  ? "This invoice was cancelled"
                  : payable
                    ? "Amount due"
                    : "Paid in full"}
              </p>
              <p className="text-4xl font-semibold tracking-tight tabular-nums">
                {formatInr(payable ? invoice.balance : invoice.total)}
              </p>
              {payable && invoice.dueDate && (
                <p
                  className={cn(
                    "mt-1 text-sm",
                    invoice.displayStatus === "overdue"
                      ? "font-medium text-red-600"
                      : "text-muted-foreground",
                  )}
                >
                  {invoice.displayStatus === "overdue" ? "Was due" : "Due"}{" "}
                  {formatDay(invoice.dueDate, "long")}
                </p>
              )}
            </div>
            <Button asChild variant="outline">
              <a href={`${pdfHref}?download=1`}>
                <Download />
                {payable ? "Download PDF" : "Download receipt"}
              </a>
            </Button>
          </div>

          {payable && (studio.upiQrUrl || qrSvg || studio.bankDetails) && (
            <div className="mt-6 grid gap-6 border-t border-slate-100 pt-6 sm:grid-cols-[200px_minmax(0,1fr)]">
              {(studio.upiQrUrl || qrSvg) && (
                <div className="flex flex-col items-center gap-2">
                  {studio.upiQrUrl ? (
                    // biome-ignore lint/performance/noImgElement: studio's uploaded QR
                    <img
                      src={studio.upiQrUrl}
                      alt={`UPI QR for ${studio.name}`}
                      className="size-48 rounded-lg border border-slate-200 object-contain p-1"
                    />
                  ) : (
                    <div
                      role="img"
                      aria-label={`UPI QR to pay ${formatInr(invoice.balance)}`}
                      className="size-48 rounded-lg border border-slate-200 p-1 [&>svg]:size-full"
                      // biome-ignore lint/security/noDangerouslySetInnerHtml: SVG from the qrcode library, not user input
                      dangerouslySetInnerHTML={{ __html: qrSvg ?? "" }}
                    />
                  )}
                  <p className="text-xs text-muted-foreground">
                    Scan with GPay, PhonePe or Paytm
                  </p>
                </div>
              )}
              <div className="space-y-4 text-sm">
                {studio.upiId && (
                  <div>
                    <p className="text-xs text-muted-foreground">UPI ID</p>
                    <p className="font-medium">{studio.upiId}</p>
                    {studio.upiName && (
                      <p className="text-xs text-muted-foreground">
                        {studio.upiName}
                      </p>
                    )}
                  </div>
                )}
                {studio.bankDetails && (
                  <div>
                    <p className="text-xs text-muted-foreground">
                      Bank transfer
                    </p>
                    <p className="whitespace-pre-line">{studio.bankDetails}</p>
                  </div>
                )}
                {studio.upiQrUrl && (
                  <p className="text-xs text-muted-foreground">
                    Enter {formatInr(invoice.balance)} when you pay.
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Add “{invoice.displayNumber}” to the payment note.
                </p>
                <UpiPayButtons upiLink={upiLink} upiId={studio.upiId} />
              </div>
            </div>
          )}

          {payable && invoice.status === "sent" && (
            <div className="mt-6 border-t border-slate-100 pt-5">
              <InvoicePaidClaim
                token={token}
                claimed={Boolean(invoice.clientClaim)}
              />
            </div>
          )}
        </section>

        {/* Line items */}
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-5 py-3 font-medium">Item</th>
                <th className="px-5 py-3 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoice.items.map((item, index) => (
                <tr key={`${index}-${item.description}`}>
                  <td className="px-5 py-3">{item.description}</td>
                  <td className="px-5 py-3 text-right tabular-nums">
                    {formatInr(item.amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <dl className="space-y-1.5 border-t border-slate-200 bg-slate-50/60 px-5 py-4 text-sm">
            {invoice.taxPercent > 0 && (
              <>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Subtotal</dt>
                  <dd className="tabular-nums">{formatInr(totals.subtotal)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">
                    GST ({invoice.taxPercent}%)
                  </dt>
                  <dd className="tabular-nums">{formatInr(totals.tax)}</dd>
                </div>
              </>
            )}
            <div className="flex justify-between text-base font-semibold">
              <dt>Total</dt>
              <dd className="tabular-nums">{formatInr(invoice.total)}</dd>
            </div>
            {invoice.payments.map((payment, index) => (
              <div
                key={`${index}-${payment.amount}`}
                className="flex justify-between text-emerald-700"
              >
                <dt>
                  Paid {formatDay(payment.date)} ·{" "}
                  {paymentModeLabels[payment.mode]}
                </dt>
                <dd className="tabular-nums">−{formatInr(payment.amount)}</dd>
              </div>
            ))}
            {studio.showAmountInWords && (
              <p className="pt-1 text-right text-xs text-muted-foreground">
                {amountInWords(invoice.total)}
              </p>
            )}
          </dl>
        </section>

        {(invoice.notes || studio.terms) && (
          <section className="space-y-2 text-sm text-muted-foreground">
            {invoice.notes && (
              <p className="whitespace-pre-line">{invoice.notes}</p>
            )}
            {studio.terms && <p>Terms: {studio.terms}</p>}
          </section>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
          <span>
            {studio.name}
            {studio.gstNumber ? ` · GSTIN ${studio.gstNumber}` : ""}
          </span>
          {studio.phone && (
            <a
              href={`tel:${studio.phone}`}
              className="inline-flex items-center gap-1 hover:text-foreground"
            >
              <Phone className="size-3" />
              {studio.phone}
            </a>
          )}
        </footer>
        <p className="text-center text-[11px] text-muted-foreground">
          Sent with {STUDIO_NAME} by Photographers4U
        </p>
      </div>
    </main>
  );
}
