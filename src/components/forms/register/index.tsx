"use client";

import { Camera, Search } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { EmailOtpForm } from "@/components/forms/email-otp";
import { FieldSeparator } from "@/components/ui/field";
import {
  getRegisterCallbackUrl,
  type RegisterIntent,
} from "@/lib/auth-redirect";
import { cn } from "@/lib/utils";
import { AuthContainer, type AuthMode, AuthModeToggle } from "../../auth-ui";
import { MagicLinkForm } from "../magic-link";
import { RegisterFields } from "./fields";

const intentOptions: Array<{
  value: RegisterIntent;
  label: string;
  hint: string;
  icon: typeof Camera;
}> = [
  {
    value: "photographer",
    label: "I'm a photographer",
    hint: "List your work & run P4U Studio",
    icon: Camera,
  },
  {
    value: "client",
    label: "I want to hire",
    hint: "Save & contact photographers",
    icon: Search,
  },
];

export const RegisterForm = ({
  initialIntent = "client",
}: {
  initialIntent?: RegisterIntent;
}) => {
  const [mode, setMode] = useState<AuthMode>("otp");
  const [intent, setIntent] = useState<RegisterIntent>(initialIntent);
  const callbackUrl = getRegisterCallbackUrl(intent);

  return (
    <AuthContainer
      title={
        intent === "photographer"
          ? "Join Photographers4U as a photographer"
          : "Create your account"
      }
      subtitle={
        intent === "photographer"
          ? "Get a free profile, enquiries from clients, and P4U Studio to run your shoots."
          : "Save photographers you like and reach out to them directly."
      }
    >
      <div className="flex flex-col gap-6">
        <fieldset className="grid grid-cols-2 gap-2">
          <legend className="sr-only">Account type</legend>
          {intentOptions.map(({ value, label, hint, icon: Icon }) => (
            <button
              key={value}
              type="button"
              aria-pressed={intent === value}
              onClick={() => setIntent(value)}
              className={cn(
                "flex flex-col items-start gap-1 rounded-lg border p-3 text-left transition-colors",
                intent === value
                  ? "border-primary bg-primary/5 ring-1 ring-primary"
                  : "border-zinc-200 hover:border-zinc-300",
              )}
            >
              <Icon
                className={cn(
                  "size-4",
                  intent === value ? "text-primary" : "text-muted-foreground",
                )}
              />
              <span className="text-sm font-medium">{label}</span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </button>
          ))}
        </fieldset>

        {mode === "otp" ? (
          <EmailOtpForm
            callbackUrl={callbackUrl}
            collectName
            submitLabel="Continue"
          />
        ) : mode === "email-password" ? (
          <RegisterFields callbackUrl={callbackUrl} />
        ) : (
          <MagicLinkForm callbackUrl={callbackUrl} />
        )}

        <FieldSeparator>or</FieldSeparator>

        <AuthModeToggle mode={mode} onChange={setMode} />

        <p className="text-center text-sm text-muted-foreground">
          Already have an account?{" "}
          <Link
            href={
              intent === "photographer"
                ? `/login?callbackUrl=${encodeURIComponent(callbackUrl)}`
                : "/login"
            }
            className="text-foreground underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      </div>
      <div className="px-2 text-center text-xs text-muted-foreground">
        By creating an account, you agree to our{" "}
        <Link href="/terms" className="underline underline-offset-4">
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link href="/privacy-policy" className="underline underline-offset-4">
          Privacy Policy
        </Link>
        .
      </div>
    </AuthContainer>
  );
};
