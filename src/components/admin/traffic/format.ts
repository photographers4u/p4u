import { formatCount, formatRate } from "@/lib/admin-analytics-format";

export { formatCount, formatRate };

export function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest === 0 ? `${minutes}m` : `${minutes}m ${rest}s`;
}

export function formatDecimal(value: number | null, digits = 1) {
  return value === null ? "—" : value.toFixed(digits);
}

/** Milliseconds as "820 ms" or "2.4 s". */
export function formatMs(value: number | null) {
  if (value === null) return "—";
  return value < 1000
    ? `${Math.round(value)} ms`
    : `${(value / 1000).toFixed(value < 10000 ? 1 : 0)} s`;
}

/** A vital's value in its own unit (CLS has none). */
export function formatVital(name: string, value: number | null) {
  if (value === null) return "—";
  return name === "cls" ? value.toFixed(2) : formatMs(value);
}

/** Change against the previous period, as "+12%" / "−4%". */
export function formatChange(current: number, previous: number) {
  if (previous === 0) return current === 0 ? null : "New";
  const ratio = (current - previous) / previous;
  if (Math.abs(ratio) < 0.005) return "0%";
  const percent = Math.abs(ratio * 100).toFixed(Math.abs(ratio) < 0.1 ? 1 : 0);
  return `${ratio > 0 ? "+" : "−"}${percent}%`;
}

const timeAgoFormatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });

export function formatTimeAgo(iso: string, now = Date.now()) {
  const seconds = Math.round((Date.parse(iso) - now) / 1000);
  if (Math.abs(seconds) < 60) return timeAgoFormatter.format(seconds, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return timeAgoFormatter.format(minutes, "minute");
  return timeAgoFormatter.format(Math.round(minutes / 60), "hour");
}
