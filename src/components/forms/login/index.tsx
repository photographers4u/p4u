"use client";

import { ArrowLeft, Mail, MessageCircle } from "lucide-react";
import { useState } from "react";
import {
  AuthContainer,
  type AuthMode,
  AuthModeToggle,
} from "@/components/auth-ui";
import { EmailOtpForm } from "@/components/forms/email-otp";
import { LoginFields } from "@/components/forms/login/fields";
import { MagicLinkForm } from "@/components/forms/magic-link";
import { PhoneOtpForm } from "@/components/forms/phone-otp";
import { FieldSeparator } from "@/components/ui/field";
import { DEFAULT_AUTH_CALLBACK_URL } from "@/lib/auth-redirect";

const emailSubtitles: Record<AuthMode, string> = {
  otp: "Enter your email and we'll send you a one-time code.",
  magic: "We'll send you a secure link to sign in.",
  "email-password":
    "Enter your email and password to continue. Unverified accounts will get a fresh verification link.",
};

/**
 * One screen for both logging in and signing up: WhatsApp OTP finds the
 * account for the number or creates it. Email sign-in stays available as a
 * fallback for accounts created before phone sign-in existed.
 */
export const LoginForm = ({
  callbackUrl = DEFAULT_AUTH_CALLBACK_URL,
  title = "Log in or sign up",
}: {
  callbackUrl?: string;
  title?: string;
}) => {
  const [channel, setChannel] = useState<"phone" | "email">("phone");
  const [emailMode, setEmailMode] = useState<AuthMode>("otp");

  if (channel === "email") {
    return (
      <AuthContainer
        title="Continue with email"
        subtitle={emailSubtitles[emailMode]}
      >
        <div className="flex flex-col gap-6">
          {emailMode === "otp" ? (
            <EmailOtpForm callbackUrl={callbackUrl} />
          ) : emailMode === "email-password" ? (
            <LoginFields callbackUrl={callbackUrl} />
          ) : (
            <MagicLinkForm callbackUrl={callbackUrl} />
          )}

          <FieldSeparator>or</FieldSeparator>

          <AuthModeToggle mode={emailMode} onChange={setEmailMode} />

          <button
            type="button"
            onClick={() => setChannel("phone")}
            className="inline-flex items-center justify-center gap-2 text-sm font-medium text-foreground underline-offset-4 hover:underline"
          >
            <ArrowLeft className="size-4" />
            <MessageCircle className="size-4 text-emerald-600" />
            Use WhatsApp instead
          </button>
        </div>
      </AuthContainer>
    );
  }

  return (
    <AuthContainer
      title={title}
      subtitle="Enter your WhatsApp number. New here? We'll create your account."
    >
      <div className="flex flex-col gap-6">
        <PhoneOtpForm callbackUrl={callbackUrl} askName="if-new" />

        <FieldSeparator>or</FieldSeparator>

        <button
          type="button"
          onClick={() => setChannel("email")}
          className="inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-input bg-background text-sm font-medium transition-colors hover:bg-muted"
        >
          <Mail className="size-4" />
          Continue with email
        </button>

        <p className="text-center text-xs text-muted-foreground">
          Signed up with email before? Use “Continue with email”, then add your
          WhatsApp number in account settings.
        </p>
      </div>
    </AuthContainer>
  );
};
