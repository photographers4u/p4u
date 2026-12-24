import {
  Document,
  Page,
  renderToBuffer,
  Text,
  View,
} from "@react-pdf/renderer";
import {
  formatInr,
  formatQuoteNumber,
  quotationStatusLabels,
  quotationTotals,
  shootTypeLabels,
} from "@/lib/studio";
import { accent, formatDate, muted, s } from "@/server/pdf/pdf-theme";
import type { PublicQuotation } from "@/server/services/studio-ops";

const BADGE: Record<string, { bg: string; fg: string }> = {
  accepted: { bg: "#ecfdf5", fg: "#047857" },
  declined: { bg: "#fef2f2", fg: "#b91c1c" },
  changes_requested: { bg: "#fffbeb", fg: "#b45309" },
  superseded: { bg: "#f1f5f9", fg: "#64748b" },
  sent: { bg: "#f0f9ff", fg: "#0369a1" },
};

function QuoteDocument({ data }: { data: PublicQuotation }) {
  const { quotation, studio } = data;
  const totals = quotationTotals(quotation);
  const number = `${formatQuoteNumber(quotation.number)}${
    (quotation.revision ?? 1) > 1 ? ` · Rev ${quotation.revision}` : ""
  }`;
  const badge = BADGE[quotation.status] ?? BADGE.sent;

  return (
    <Document
      title={`Quotation ${formatQuoteNumber(quotation.number)}`}
      author={studio.name}
      creator="Photographers4U"
    >
      <Page size="A4" style={s.page}>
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
            <Text style={s.title}>QUOTATION</Text>
            <Text style={{ textAlign: "right", fontWeight: 700, marginTop: 2 }}>
              {number}
            </Text>
            <Text
              style={[s.badge, { backgroundColor: badge.bg, color: badge.fg }]}
            >
              {quotationStatusLabels[quotation.status]}
            </Text>
          </View>
        </View>

        <View style={[s.between, { marginTop: 26 }]}>
          <View style={{ maxWidth: 240 }}>
            <Text style={s.label}>Prepared for</Text>
            <Text style={{ fontWeight: 700, fontSize: 11 }}>
              {quotation.clientName}
            </Text>
            {quotation.clientPhone ? (
              <Text style={s.small}>{quotation.clientPhone}</Text>
            ) : null}
            {quotation.clientEmail ? (
              <Text style={s.small}>{quotation.clientEmail}</Text>
            ) : null}
          </View>
          <View style={s.row}>
            <View style={{ marginRight: 22 }}>
              <Text style={s.label}>Shoot</Text>
              <Text>{shootTypeLabels[quotation.shootType]}</Text>
              {quotation.eventDate ? (
                <Text style={s.small}>{formatDate(quotation.eventDate)}</Text>
              ) : null}
            </View>
            <View>
              <Text style={s.label}>Valid until</Text>
              <Text>{formatDate(quotation.validUntil)}</Text>
            </View>
          </View>
        </View>

        {quotation.venue ? (
          <Text style={[s.small, { marginTop: 10 }]}>
            Venue: {quotation.venue}
          </Text>
        ) : null}

        <Text style={{ marginTop: 18, fontSize: 11, fontWeight: 700 }}>
          {quotation.title}
        </Text>

        <View style={s.table}>
          <View style={s.th}>
            <Text style={{ width: 24 }}>#</Text>
            <Text style={{ flex: 1 }}>Description</Text>
            <Text style={{ width: 40, textAlign: "right" }}>Qty</Text>
            <Text style={{ width: 80, textAlign: "right" }}>Rate</Text>
            <Text style={{ width: 90, textAlign: "right" }}>Amount</Text>
          </View>
          {quotation.items.map((item, index) => (
            <View key={item.id} style={s.tr} wrap={false}>
              <Text style={{ width: 24, color: muted }}>{index + 1}</Text>
              <Text style={{ flex: 1 }}>{item.description}</Text>
              <Text style={{ width: 40, textAlign: "right" }}>
                {item.quantity}
              </Text>
              <Text style={{ width: 80, textAlign: "right" }}>
                {formatInr(item.unitPrice)}
              </Text>
              <Text style={{ width: 90, textAlign: "right" }}>
                {formatInr(item.quantity * item.unitPrice)}
              </Text>
            </View>
          ))}
        </View>

        <View style={s.totals} wrap={false}>
          <View style={s.totalRow}>
            <Text style={{ color: muted }}>Subtotal</Text>
            <Text>{formatInr(totals.subtotal)}</Text>
          </View>
          {totals.discount > 0 ? (
            <View style={s.totalRow}>
              <Text style={{ color: muted }}>Discount</Text>
              <Text>−{formatInr(totals.discount)}</Text>
            </View>
          ) : null}
          {quotation.taxPercent > 0 ? (
            <View style={s.totalRow}>
              <Text style={{ color: muted }}>
                GST ({quotation.taxPercent}%)
              </Text>
              <Text>{formatInr(totals.tax)}</Text>
            </View>
          ) : null}
          <View style={s.grand}>
            <Text>Total</Text>
            <Text style={{ color: accent }}>{formatInr(totals.total)}</Text>
          </View>
        </View>

        {quotation.paymentPolicy ? (
          <View style={s.box} wrap={false}>
            <Text style={s.label}>Payment schedule</Text>
            <Text style={{ lineHeight: 1.45 }}>{quotation.paymentPolicy}</Text>
          </View>
        ) : null}

        {quotation.terms ? (
          <View style={{ marginTop: 18 }}>
            <Text style={s.label}>Terms</Text>
            <Text style={[s.small, { lineHeight: 1.45 }]}>
              {quotation.terms}
            </Text>
          </View>
        ) : null}

        <View style={s.footer} fixed>
          <Text>
            {studio.name} · {formatQuoteNumber(quotation.number)}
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

export async function renderQuotePdf(data: PublicQuotation) {
  return renderToBuffer(<QuoteDocument data={data} />);
}
