"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AuthContainer,
  type AuthMode,
  AuthModeToggle,
} from "@/components/auth-ui";
import { EmailOtpForm } from "@/components/forms/email-otp";
import { LoginFields } from "@/components/forms/login/fields";
import { MagicLinkForm } from "@/components/forms/magic-link";
import { FieldSeparator } from "@/components/ui/field";
import { DEFAULT_AUTH_CALLBACK_URL } from "@/lib/auth-redirect";

const subtitles: Record<AuthMode, string> = {
  otp: "Enter your email and we'll send you a one-time code.",
  magic: "We'll send you a secure link to sign in.",
  "email-password":
    "Enter your email and password to continue. Unverified accounts will get a fresh verification link.",
};

export const LoginForm = ({
  callbackUrl = DEFAULT_AUTH_CALLBACK_URL,
}: {
  callbackUrl?: string;
}) => {
  const [mode, setMode] = useState<AuthMode>("otp");

  return (
    <AuthContainer title="Welcome back" subtitle={subtitles[mode]}>
      <div className="flex flex-col gap-6">
        {mode === "otp" ? (
          <EmailOtpForm callbackUrl={callbackUrl} />
        ) : mode === "email-password" ? (
          <LoginFields callbackUrl={callbackUrl} />
        ) : (
          <MagicLinkForm callbackUrl={callbackUrl} />
        )}

        <FieldSeparator>or</FieldSeparator>

        <AuthModeToggle mode={mode} onChange={setMode} />

        <p className="text-center text-sm text-muted-foreground">
          Don't have an account?{" "}
          <Link
            href="/register"
            className="text-foreground underline underline-offset-4"
          >
            Create one
          </Link>
        </p>
      </div>
    </AuthContainer>
  );
};
