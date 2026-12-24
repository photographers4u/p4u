import { Button, Section, Text } from "@react-email/components";
import type * as React from "react";
import { EmailLayout } from "../../components/email-layout";

export interface StudioUpdateProps {
  preview: string;
  heading: string;
  /** Paragraphs, in order. */
  lines: string[];
  cta?: { label: string; url: string } | null;
  footnote?: string | null;
}

/**
 * One layout for every Studio notification email (new enquiry, quote sent,
 * gallery ready…): a heading, a few short paragraphs and one button.
 */
export default function StudioUpdateTemplate({
  preview,
  heading,
  lines,
  cta,
  footnote,
}: StudioUpdateProps) {
  return (
    <EmailLayout preview={preview}>
      <Text style={styles.heading}>{heading}</Text>
      {lines.map((line) => (
        <Text key={line} style={styles.body}>
          {line}
        </Text>
      ))}
      {cta && (
        <Section style={styles.buttonSection}>
          <Button href={cta.url} style={styles.button}>
            {cta.label}
          </Button>
        </Section>
      )}
      {footnote && <Text style={styles.footnote}>{footnote}</Text>}
    </EmailLayout>
  );
}

const styles = {
  heading: {
    fontSize: "22px",
    fontWeight: "700",
    color: "#1a1a1a",
    margin: "0 0 20px",
  },
  body: {
    fontSize: "15px",
    color: "#3f3f46",
    lineHeight: "1.6",
    margin: "0 0 12px",
    whiteSpace: "pre-line",
  },
  buttonSection: { margin: "28px 0" },
  button: {
    backgroundColor: "#1a1a1a",
    borderRadius: "6px",
    color: "#ffffff",
    fontSize: "15px",
    fontWeight: "600",
    padding: "12px 24px",
    textDecoration: "none",
  },
  footnote: { fontSize: "13px", color: "#71717a", margin: "0" },
} satisfies Record<string, React.CSSProperties>;
