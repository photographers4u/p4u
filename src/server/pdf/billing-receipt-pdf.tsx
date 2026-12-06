import {
  Document,
  Page,
  renderToBuffer,
  Text,
  View,
} from "@react-pdf/renderer";
import { formatInr } from "@/lib/studio";
import { formatDate, muted, s } from "@/server/pdf/pdf-theme";
import type { BillingReceipt } from "@/server/services/billing";

export const formatReceiptNumber = (n: number) =>
  `P4U-${String(n).padStart(4, "0")}`;

/**
 * P4U -> photographer receipt for a plan debit. With P4U_GSTIN set it's a
 * tax invoice: the plan price includes 18% GST, split out here.
 */
function ReceiptDocument({ data }: { data: BillingReceipt }) {
  const { payment, studio, seller } = data;
  const total = payment.amountPaise / 100;
  const taxInvoice = !!seller.gstin;
  const taxable = taxInvoice ? Math.round((total / 1.18) * 100) / 100 : total;
  const gst = Math.round((total - taxable) * 100) / 100;
  const number = formatReceiptNumber(payment.number);

  return (
    <Document
      title={`${taxInvoice ? "Tax invoice" : "Receipt"} ${number}`}
      author={seller.name}
      creator="Photographers4U"
    >
      <Page size="A4" style={s.page}>
        <View style={s.between}>
          <View>
            <Text style={s.studio}>{seller.name}</Text>
            {seller.address ? (
              <Text style={s.small}>{seller.address}</Text>
            ) : null}
            {seller.gstin ? (
              <Text style={s.small}>GSTIN {seller.gstin}</Text>
            ) : null}
          </View>
          <View>
            <Text style={s.title}>
              {taxInvoice ? "TAX INVOICE" : "RECEIPT"}
            </Text>
            <Text style={[s.small, { textAlign: "right", marginTop: 4 }]}>
              {number}
            </Text>
            <Text style={[s.small, { textAlign: "right" }]}>
              Paid {formatDate(payment.paidAt)}
            </Text>
          </View>
        </View>

        <View style={{ marginTop: 26 }}>
          <Text style={s.label}>Billed to</Text>
          <Text style={{ fontWeight: 700 }}>{studio.name}</Text>
          {studio.ownerName ? <Text>{studio.ownerName}</Text> : null}
          {studio.city ? <Text style={s.small}>{studio.city}</Text> : null}
          {studio.phone ? <Text style={s.small}>{studio.phone}</Text> : null}
          {studio.ownerEmail ? (
            <Text style={s.small}>{studio.ownerEmail}</Text>
          ) : null}
          {studio.gstNumber ? (
            <Text style={s.small}>GSTIN {studio.gstNumber}</Text>
          ) : null}
        </View>

        <View style={s.table}>
          <View style={s.th}>
            <Text style={{ flex: 1 }}>Description</Text>
            <Text style={{ width: 110, textAlign: "right" }}>Amount</Text>
          </View>
          <View style={s.tr}>
            <View style={{ flex: 1 }}>
              <Text>P4U Studio: {payment.planName}</Text>
              <Text style={s.small}>
                Service period until {formatDate(payment.periodEnd)} · SAC
                998314
              </Text>
            </View>
            <Text style={{ width: 110, textAlign: "right" }}>
              {formatInr(taxable)}
            </Text>
          </View>
        </View>

        <View style={s.totals}>
          {taxInvoice ? (
            <>
              <View style={s.totalRow}>
                <Text>Taxable value</Text>
                <Text>{formatInr(taxable)}</Text>
              </View>
              <View style={s.totalRow}>
                <Text>GST 18%</Text>
                <Text>{formatInr(gst)}</Text>
              </View>
            </>
          ) : null}
          <View style={s.grand}>
            <Text>Paid</Text>
            <Text>{formatInr(total)}</Text>
          </View>
        </View>

        <Text style={{ marginTop: 22, color: muted, fontSize: 8.5 }}>
          Paid by UPI Autopay (Cashfree payment {payment.cfPaymentId}). This is
          a computer-generated document and needs no signature.
        </Text>

        <View style={s.footer} fixed>
          <Text>
            {seller.name} · {number}
          </Text>
          <Text>photographers4u.com</Text>
        </View>
      </Page>
    </Document>
  );
}

export async function renderBillingReceiptPdf(data: BillingReceipt) {
  return renderToBuffer(<ReceiptDocument data={data} />);
}
