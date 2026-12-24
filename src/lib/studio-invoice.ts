import type {
  InvoiceDisplayStatus,
  InvoiceItem,
  InvoiceKind,
  InvoiceStatus,
} from "@/zod/schema/studio-invoice";

/** Whether clients have a way to pay: a UPI ID, an uploaded QR or bank details. */
export function hasPaymentDetails(
  settings:
    | {
        upiId?: string | null;
        upiQrUrl?: string | null;
        bankDetails?: string | null;
      }
    | null
    | undefined,
) {
  return Boolean(
    settings?.upiId?.trim() ||
      settings?.upiQrUrl?.trim() ||
      settings?.bankDetails?.trim(),
  );
}

export { formatInvoiceNumber } from "@/lib/studio";

export function invoiceTotals(items: InvoiceItem[], taxPercent: number) {
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0);
  const tax = Math.round((subtotal * taxPercent) / 100);
  return { subtotal, tax, total: subtotal + tax };
}

/**
 * What the invoice is right now. Stored status only knows draft/sent/void;
 * paid, part paid and overdue follow from payments and the due date.
 */
export function invoiceDisplayStatus(
  invoice: {
    status: InvoiceStatus;
    total: number;
    paid: number;
    dueDate: Date | string | null;
  },
  today: string,
): InvoiceDisplayStatus {
  if (invoice.status === "void") return "void";
  if (invoice.paid >= invoice.total) return "paid";
  if (invoice.status === "draft") return "draft";
  const due =
    invoice.dueDate instanceof Date
      ? invoice.dueDate.toISOString().slice(0, 10)
      : invoice.dueDate;
  if (due && due < today) return "overdue";
  return invoice.paid > 0 ? "part_paid" : "sent";
}

export const invoiceStatusLabels: Record<InvoiceDisplayStatus, string> = {
  draft: "Draft",
  sent: "Sent",
  part_paid: "Part paid",
  paid: "Paid",
  overdue: "Overdue",
  void: "Cancelled",
};

export const invoiceStatusStyles: Record<InvoiceDisplayStatus, string> = {
  draft: "bg-slate-100 text-slate-700",
  sent: "bg-sky-50 text-sky-700",
  part_paid: "bg-amber-50 text-amber-700",
  paid: "bg-emerald-50 text-emerald-700",
  overdue: "bg-red-50 text-red-700",
  void: "bg-slate-100 text-slate-500 line-through",
};

export const invoiceKindLabels: Record<InvoiceKind, string> = {
  advance: "Advance",
  instalment: "Instalment",
  final: "Final balance",
  custom: "Invoice",
};

/**
 * A `upi://pay` link: opens GPay/PhonePe/Paytm with the amount filled in,
 * and is what the QR on the invoice encodes.
 */
export function upiPayLink({
  upiId,
  payeeName,
  amount,
  note,
}: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}) {
  // Some UPI apps reject "%40" for "@" or "+" for spaces, so encode by hand.
  const encode = (value: string) => encodeURIComponent(value);
  return [
    `upi://pay?pa=${upiId.trim()}`,
    `pn=${encode(payeeName.slice(0, 50))}`,
    `am=${amount.toFixed(2)}`,
    "cu=INR",
    `tn=${encode(note.slice(0, 50))}`,
  ].join("&");
}

/** "One lakh twenty thousand rupees only" for invoices that want words. */
export function amountInWords(amount: number) {
  const ones = [
    "",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
    "fourteen",
    "fifteen",
    "sixteen",
    "seventeen",
    "eighteen",
    "nineteen",
  ];
  const tens = [
    "",
    "",
    "twenty",
    "thirty",
    "forty",
    "fifty",
    "sixty",
    "seventy",
    "eighty",
    "ninety",
  ];
  const twoDigits = (n: number) =>
    n < 20
      ? ones[n]
      : `${tens[Math.floor(n / 10)]}${n % 10 ? ` ${ones[n % 10]}` : ""}`;
  const threeDigits = (n: number) => {
    const hundred = Math.floor(n / 100);
    const rest = n % 100;
    return [
      hundred ? `${ones[hundred]} hundred` : "",
      rest ? twoDigits(rest) : "",
    ]
      .filter(Boolean)
      .join(" ");
  };

  let n = Math.floor(amount);
  if (n === 0) return "Zero rupees only";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  n %= 10_000_000;
  const lakh = Math.floor(n / 100_000);
  n %= 100_000;
  const thousand = Math.floor(n / 1000);
  n %= 1000;
  if (crore) parts.push(`${threeDigits(crore)} crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} thousand`);
  if (n) parts.push(threeDigits(n));
  const words = `${parts.join(" ")} rupees only`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}
