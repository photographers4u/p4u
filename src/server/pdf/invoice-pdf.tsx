import {
  Document,
  Image,
  Page,
  renderToBuffer,
  Text,
  View,
} from "@react-pdf/renderer";
import QRCode from "qrcode";
import { formatInr, paymentModeLabels } from "@/lib/studio";
import {
  amountInWords,
  invoiceStatusLabels,
  invoiceTotals,
  upiPayLink,
} from "@/lib/studio-invoice";
import { formatDate, muted, s } from "@/server/pdf/pdf-theme";
import type { PublicInvoice } from "@/server/services/studio-invoices";

const BADGE: Record<string, { bg: string; fg: string }> = {
  paid: { bg: "#ecfdf5", fg: "#047857" },
  part_paid: { bg: "#fffbeb", fg: "#b45309" },
  overdue: { bg: "#fef2f2", fg: "#b91c1c" },
  void: { bg: "#f1f5f9", fg: "#64748b" },
  sent: { bg: "#f0f9ff", fg: "#0369a1" },
  draft: { bg: "#f1f5f9", fg: "#334155" },
};

function InvoiceDocument({
  data,
  qr,
}: {
  data: PublicInvoice;
  qr: string | null;
}) {
  const { invoice, studio } = data;
  const totals = invoiceTotals(invoice.items, invoice.taxPercent);
  const badge = BADGE[invoice.displayStatus] ?? BADGE.sent;
  const issued = invoice.sentAt ?? invoice.createdAt;

  return (
    <Document
      title={`Invoice ${invoice.displayNumber}`}
      author={studio.name}
      creator="Photographers4U"
    >
      <Page size="A4" style={s.page}>
        {/* Studio and invoice header */}
        <View style={s.between}>
          <View style={{ maxWidth: 280 }}>
            <Text style={s.studio}>{studio.name}</Text>
            {studio.city ? <Text style={s.small}>{studio.city}</Text> : null}
            {studio.phone ? <Text style={s.small}>{studio.phone}</Text> : null}
            {studio.gstNumber ? (
              <Text style={[s.small, { marginTop: 2 }]}>
                GSTIN {studio.gstNumber}
              </Text>
            ) : null}
          </View>
          <View>
            <Text style={s.title}>INVOICE</Text>
            <Text style={{ textAlign: "right", fontWeight: 700, marginTop: 2 }}>
              {invoice.displayNumber}
            </Text>
            <Text
              style={[s.badge, { backgroundColor: badge.bg, color: badge.fg }]}
            >
              {invoiceStatusLabels[invoice.displayStatus]}
            </Text>
          </View>
        </View>

        {/* Bill to / dates */}
        <View style={[s.between, { marginTop: 26 }]}>
          <View>
            <Text style={s.label}>Billed to</Text>
            <Text style={{ fontWeight: 700, fontSize: 11 }}>
              {invoice.clientName}
            </Text>
            {invoice.clientPhone ? (
              <Text style={s.small}>{invoice.clientPhone}</Text>
            ) : null}
            {invoice.clientEmail ? (
              <Text style={s.small}>{invoice.clientEmail}</Text>
            ) : null}
          </View>
          <View style={s.row}>
            <View style={{ marginRight: 28 }}>
              <Text style={s.label}>Issued</Text>
              <Text>{formatDate(issued)}</Text>
            </View>
            <View>
              <Text style={s.label}>Due</Text>
              <Text>
                {invoice.dueDate ? formatDate(invoice.dueDate) : "On receipt"}
              </Text>
            </View>
          </View>
        </View>

        <Text style={{ marginTop: 18, fontSize: 11, fontWeight: 700 }}>
          {invoice.title}
        </Text>

        {/* Items */}
        <View style={s.table}>
          <View style={s.th}>
            <Text style={{ width: 24 }}>#</Text>
            <Text style={{ flex: 1 }}>Description</Text>
            <Text style={{ width: 110, textAlign: "right" }}>Amount</Text>
          </View>
          {invoice.items.map((item, index) => (
            <View
              key={`${index}-${item.description}`}
              style={s.tr}
              wrap={false}
            >
              <Text style={{ width: 24, color: muted }}>{index + 1}</Text>
              <Text style={{ flex: 1 }}>{item.description}</Text>
              <Text style={{ width: 110, textAlign: "right" }}>
                {formatInr(item.amount)}
              </Text>
            </View>
          ))}
        </View>

        {/* Totals */}
        <View style={s.totals} wrap={false}>
          <View style={s.totalRow}>
            <Text style={{ color: muted }}>Subtotal</Text>
            <Text>{formatInr(totals.subtotal)}</Text>
          </View>
          {invoice.taxPercent > 0 ? (
            <View style={s.totalRow}>
              <Text style={{ color: muted }}>GST ({invoice.taxPercent}%)</Text>
              <Text>{formatInr(totals.tax)}</Text>
            </View>
          ) : null}
          <View style={s.grand}>
            <Text>Total</Text>
            <Text>{formatInr(invoice.total)}</Text>
          </View>
          {invoice.paid > 0 ? (
            <View style={[s.totalRow, { marginTop: 4, color: "#047857" }]}>
              <Text>Paid</Text>
              <Text>−{formatInr(invoice.paid)}</Text>
            </View>
          ) : null}
          {invoice.displayStatus !== "void" ? (
            <View style={s.due}>
              <Text>{invoice.balance > 0 ? "Amount due" : "Balance"}</Text>
              <Text>{formatInr(invoice.balance)}</Text>
            </View>
          ) : null}
        </View>

        {studio.showAmountInWords ? (
          <Text style={[s.small, { marginTop: 8, textAlign: "right" }]}>
            {amountInWords(invoice.total)}
          </Text>
        ) : null}

        {/* Payments received */}
        {invoice.payments.length > 0 ? (
          <View style={{ marginTop: 18 }} wrap={false}>
            <Text style={s.label}>Payments received</Text>
            {invoice.payments.map((payment, index) => (
              <View
                key={`${index}-${payment.amount}`}
                style={[s.between, { paddingVertical: 2 }]}
              >
                <Text>
                  {formatDate(payment.date)} · {paymentModeLabels[payment.mode]}
                </Text>
                <Text>{formatInr(payment.amount)}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* How to pay */}
        {invoice.balance > 0 &&
        invoice.displayStatus !== "void" &&
        (qr || studio.bankDetails) ? (
          <View style={[s.box, s.row]} wrap={false}>
            {qr ? (
              <View style={{ marginRight: 16, alignItems: "center" }}>
                {/* biome-ignore lint/a11y/useAltText: react-pdf Image has no alt */}
                <Image src={qr} style={{ width: 92, height: 92 }} />
                <Text style={[s.small, { marginTop: 2 }]}>Scan to pay</Text>
              </View>
            ) : null}
            <View style={{ flex: 1 }}>
              <Text style={s.label}>How to pay</Text>
              {studio.upiId ? (
                <Text style={{ marginBottom: 6 }}>
                  UPI: <Text style={{ fontWeight: 700 }}>{studio.upiId}</Text>
                  {studio.upiName ? ` (${studio.upiName})` : ""}
                </Text>
              ) : null}
              {studio.bankDetails ? (
                <Text style={{ lineHeight: 1.45 }}>{studio.bankDetails}</Text>
              ) : null}
              <Text style={[s.small, { marginTop: 6 }]}>
                Please mention {invoice.displayNumber} in the payment note.
              </Text>
            </View>
          </View>
        ) : null}

        {invoice.notes || studio.notes || studio.terms ? (
          <View style={{ marginTop: 18 }}>
            {invoice.notes ? (
              <Text style={{ marginBottom: 6, lineHeight: 1.45 }}>
                {invoice.notes}
              </Text>
            ) : null}
            {studio.notes ? (
              <Text style={[s.small, { marginBottom: 4, lineHeight: 1.45 }]}>
                {studio.notes}
              </Text>
            ) : null}
            {studio.terms ? (
              <Text style={[s.small, { lineHeight: 1.45 }]}>
                Terms: {studio.terms}
              </Text>
            ) : null}
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text>
            {studio.name} · {invoice.displayNumber}
          </Text>
          <Text
            render={({ pageNumber, totalPages }) =>
              `Made with Photographers4U · ${pageNumber}/${totalPages}`
            }
          />
        </View>
      </Page>
    </Document>
  );
}

/** Renders an invoice (or receipt, once paid) to PDF bytes. */
export async function renderInvoicePdf(data: PublicInvoice) {
  const { invoice, studio } = data;
  const payable = invoice.balance > 0 && invoice.displayStatus !== "void";
  // The studio's own uploaded QR wins; otherwise one from their UPI ID with
  // the amount filled in.
  const qr = !payable
    ? null
    : studio.upiQrUrl
      ? studio.upiQrUrl
      : studio.upiId
        ? await QRCode.toDataURL(
            upiPayLink({
              upiId: studio.upiId,
              payeeName: studio.upiName ?? studio.name,
              amount: invoice.balance,
              note: invoice.displayNumber,
            }),
            { margin: 1, width: 360, errorCorrectionLevel: "M" },
          )
        : null;
  return renderToBuffer(<InvoiceDocument data={data} qr={qr} />);
}
