import { Section, Text } from "@react-email/components";
import type * as React from "react";
import { siteConfig } from "@/config/site";
import { EmailLayout } from "../../components/email-layout";

interface SignInOtpProps {
  otp: string;
  expiresInMinutes: number;
}

export default function SignInOtpTemplate({
  otp,
  expiresInMinutes,
}: SignInOtpProps) {
  return (
    <EmailLayout preview={`${otp} is your ${siteConfig.name} sign-in code`}>
      <Text style={styles.heading}>Your sign-in code</Text>
      <Text style={styles.body}>
        Enter this code on {siteConfig.name} to continue. It expires in{" "}
        {expiresInMinutes} minutes.
      </Text>
      <Section style={styles.codeSection}>
        <Text style={styles.code}>{otp}</Text>
      </Section>
      <Text style={styles.disclaimer}>
        Never share this code with anyone. {siteConfig.name} will never ask you
        for it. If you didn't try to sign in, you can safely ignore this email.
      </Text>
    </EmailLayout>
  );
}

SignInOtpTemplate.PreviewProps = {
  otp: "482913",
  expiresInMinutes: 10,
} satisfies SignInOtpProps;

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
  },
  codeSection: {
    margin: "24px 0",
    padding: "18px 0",
    borderRadius: "8px",
    backgroundColor: "#f4f4f5",
    textAlign: "center",
  },
  code: {
    fontSize: "34px",
    fontWeight: "700",
    letterSpacing: "10px",
    color: "#1a1a1a",
    margin: "0",
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  },
  disclaimer: {
    fontSize: "13px",
    color: "#71717a",
    margin: "0",
  },
} satisfies Record<string, React.CSSProperties>;
