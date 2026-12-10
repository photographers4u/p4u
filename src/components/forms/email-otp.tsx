"use client";

import { useRouter } from "next/navigation";
import posthog from "posthog-js";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError as FieldErrorComponent,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";
import {
  SIGN_IN_OTP_LENGTH,
  SIGN_IN_OTP_RESEND_COOLDOWN_SECONDS,
} from "@/lib/auth-otp";
import { getSafeAuthCallbackUrl } from "@/lib/auth-redirect";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type EmailOtpFormProps = {
  callbackUrl?: string;
  /** Ask for a name before sending the code (used on sign-up). */
  collectName?: boolean;
  submitLabel?: string;
};

export function EmailOtpForm({
  callbackUrl,
  collectName = false,
  submitLabel = "Send code",
}: EmailOtpFormProps) {
  const router = useRouter();
  const nameId = useId();
  const emailId = useId();
  const codeId = useId();
  const codeInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<"email" | "code">("email");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<{
    field: "name" | "email" | "code";
    message: string;
  } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    if (step === "code") codeInputRef.current?.focus();
  }, [step]);

  async function sendCode() {
    const normalizedEmail = email.trim().toLowerCase();

    if (collectName && !name.trim()) {
      setError({ field: "name", message: "Enter your name" });
      return;
    }
    if (!EMAIL_PATTERN.test(normalizedEmail)) {
      setError({ field: "email", message: "Enter a valid email address" });
      return;
    }

    setError(null);
    setIsSending(true);
    const { error: sendError } = await authClient.emailOtp.sendVerificationOtp({
      email: normalizedEmail,
      type: "sign-in",
    });
    setIsSending(false);

    if (sendError) {
      toast.error(
        sendError.status === 429
          ? "Too many attempts. Please wait a minute and try again."
          : (sendError.message ?? "Couldn't send the code. Please try again."),
      );
      return;
    }

    setEmail(normalizedEmail);
    setCode("");
    setStep("code");
    setCooldown(SIGN_IN_OTP_RESEND_COOLDOWN_SECONDS);
    toast.success(`Code sent to ${normalizedEmail}`);
  }

  async function verifyCode(value: string) {
    if (value.length !== SIGN_IN_OTP_LENGTH || isVerifying) return;

    setError(null);
    setIsVerifying(true);
    const { error: verifyError } = await authClient.signIn.emailOtp({
      email,
      otp: value,
      ...(collectName && name.trim() ? { name: name.trim() } : {}),
    });

    if (verifyError) {
      setIsVerifying(false);
      setCode("");
      codeInputRef.current?.focus();
      setError({
        field: "code",
        message:
          verifyError.status === 403
            ? "Too many wrong attempts. Request a new code."
            : "That code is incorrect or has expired.",
      });
      return;
    }

    posthog.capture("user_signed_in", { method: "email_otp" });

    setIsRedirecting(true);
    router.replace(getSafeAuthCallbackUrl(callbackUrl));
    router.refresh();
  }

  if (step === "code") {
    const isBusy = isVerifying || isRedirecting;

    return (
      <form
        className="space-y-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void verifyCode(code);
        }}
      >
        <Field data-invalid={error?.field === "code"}>
          <FieldLabel htmlFor={codeId}>Enter the 6-digit code</FieldLabel>
          <FieldContent>
            <Input
              ref={codeInputRef}
              id={codeId}
              value={code}
              onChange={(event) => {
                const digits = event.target.value
                  .replace(/\D/g, "")
                  .slice(0, SIGN_IN_OTP_LENGTH);
                setCode(digits);
                if (digits.length === SIGN_IN_OTP_LENGTH) {
                  void verifyCode(digits);
                }
              }}
              inputMode="numeric"
              autoComplete="one-time-code"
              placeholder="••••••"
              maxLength={SIGN_IN_OTP_LENGTH}
              aria-invalid={error?.field === "code"}
              disabled={isBusy}
              className="h-12 text-center font-mono text-2xl tracking-[0.5em]"
            />
          </FieldContent>
          {error?.field === "code" ? (
            <FieldErrorComponent errors={[{ message: error.message }]} />
          ) : (
            <FieldDescription>
              Sent to <span className="font-medium">{email}</span>. Check your
              spam folder if it doesn't arrive.
            </FieldDescription>
          )}
        </Field>

        <Button
          type="submit"
          disabled={isBusy || code.length !== SIGN_IN_OTP_LENGTH}
          className="w-full"
        >
          {isRedirecting
            ? "Signing you in..."
            : isVerifying
              ? "Verifying..."
              : "Verify & continue"}
        </Button>

        <div className="flex items-center justify-between text-sm">
          <button
            type="button"
            className="text-muted-foreground underline-offset-4 hover:underline"
            onClick={() => {
              setStep("email");
              setError(null);
            }}
            disabled={isBusy}
          >
            Change email
          </button>
          <button
            type="button"
            className="font-medium text-primary underline-offset-4 hover:underline disabled:text-muted-foreground disabled:no-underline"
            onClick={() => void sendCode()}
            disabled={isBusy || isSending || cooldown > 0}
          >
            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="space-y-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void sendCode();
      }}
    >
      <FieldGroup>
        {collectName ? (
          <Field data-invalid={error?.field === "name"}>
            <FieldLabel htmlFor={nameId}>Full name</FieldLabel>
            <FieldContent>
              <Input
                id={nameId}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Your name or studio name"
                autoComplete="name"
                autoFocus
                aria-invalid={error?.field === "name"}
                disabled={isSending}
              />
            </FieldContent>
            <FieldErrorComponent
              errors={
                error?.field === "name" ? [{ message: error.message }] : []
              }
            />
          </Field>
        ) : null}

        <Field data-invalid={error?.field === "email"}>
          <FieldLabel htmlFor={emailId}>Email address</FieldLabel>
          <FieldContent>
            <Input
              id={emailId}
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
              autoFocus={!collectName}
              aria-invalid={error?.field === "email"}
              disabled={isSending}
            />
          </FieldContent>
          {error?.field === "email" ? (
            <FieldErrorComponent errors={[{ message: error.message }]} />
          ) : (
            <FieldDescription>
              We'll email you a 6-digit code. No password needed.
            </FieldDescription>
          )}
        </Field>
      </FieldGroup>

      <Button type="submit" disabled={isSending} className="w-full">
        {isSending ? "Sending code..." : submitLabel}
      </Button>
    </form>
  );
}
