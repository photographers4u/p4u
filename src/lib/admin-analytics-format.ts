const numberFormatter = new Intl.NumberFormat("en-IN");
const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});
const compactInrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 1,
});
const dateFormatter = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

export function formatCount(value: number) {
  return numberFormatter.format(value);
}

/** ₹ amounts, shortened (₹12.4L) once they pass a lakh. */
export function formatInr(value: number) {
  return Math.abs(value) >= 100_000
    ? compactInrFormatter.format(value)
    : inrFormatter.format(value);
}

export function formatRate(value: number | null) {
  if (value === null) return "—";
  const percent = value * 100;
  return `${percent.toFixed(percent < 10 ? 1 : 0)}%`;
}

export function formatDate(value: Date) {
  return dateFormatter.format(value);
}

/** "Today", "3d ago", "5w ago", or a date for anything older. */
export function formatLastActive(value: Date | null, now = Date.now()) {
  if (!value) return "Never";
  const days = Math.floor((now - value.getTime()) / (24 * 60 * 60 * 1000));
  if (days < 1) return "Today";
  if (days < 14) return `${days}d ago`;
  if (days < 60) return `${Math.floor(days / 7)}w ago`;
  return dateFormatter.format(value);
}
