import path from "node:path";
import { Font, StyleSheet } from "@react-pdf/renderer";

/** Shared look for every P4U Studio PDF (invoice, quotation). */

// The built-in PDF fonts have no ₹ sign; Noto Sans does.
const FONT_DIR = path.join(process.cwd(), "public", "fonts");
Font.register({
  family: "Noto Sans",
  fonts: [
    { src: path.join(FONT_DIR, "NotoSans-Regular.ttf") },
    { src: path.join(FONT_DIR, "NotoSans-Bold.ttf"), fontWeight: 700 },
  ],
});
Font.registerHyphenationCallback((word) => [word]);

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
/** "6 Dec 2026": documents need the year, not the weekday. */
export const formatDate = (date: Date | string) =>
  dateFormatter.format(new Date(date));

export const ink = "#0f172a";
export const muted = "#64748b";
export const line = "#e2e8f0";
export const accent = "#4f46e5";

export const s = StyleSheet.create({
  page: {
    fontFamily: "Noto Sans",
    fontSize: 9.5,
    color: ink,
    paddingTop: 40,
    paddingBottom: 56,
    paddingHorizontal: 44,
  },
  row: { flexDirection: "row" },
  between: { flexDirection: "row", justifyContent: "space-between" },
  studio: { fontSize: 16, fontWeight: 700 },
  small: { fontSize: 8.5, color: muted },
  title: {
    fontSize: 22,
    fontWeight: 700,
    color: accent,
    textAlign: "right",
    letterSpacing: 1,
  },
  label: {
    fontSize: 7.5,
    color: muted,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginBottom: 3,
  },
  badge: {
    alignSelf: "flex-end",
    marginTop: 6,
    paddingVertical: 2,
    paddingHorizontal: 8,
    borderRadius: 8,
    fontSize: 8,
    fontWeight: 700,
  },
  table: { marginTop: 22, borderTop: `1 solid ${line}` },
  th: {
    flexDirection: "row",
    backgroundColor: "#f8fafc",
    borderBottom: `1 solid ${line}`,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: 8,
    color: muted,
    textTransform: "uppercase",
    letterSpacing: 0.6,
  },
  tr: {
    flexDirection: "row",
    borderBottom: `1 solid ${line}`,
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
  totals: { marginTop: 10, marginLeft: "auto", width: 230 },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3,
  },
  grand: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTop: `1 solid ${ink}`,
    marginTop: 4,
    paddingTop: 6,
    fontSize: 12,
    fontWeight: 700,
  },
  due: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
    padding: 8,
    borderRadius: 4,
    backgroundColor: "#eef2ff",
    color: accent,
    fontWeight: 700,
    fontSize: 11,
  },
  box: {
    marginTop: 22,
    padding: 12,
    border: `1 solid ${line}`,
    borderRadius: 6,
  },
  footer: {
    position: "absolute",
    bottom: 26,
    left: 44,
    right: 44,
    flexDirection: "row",
    justifyContent: "space-between",
    fontSize: 7.5,
    color: muted,
  },
});
