"use client";

import { MessageCircle } from "lucide-react";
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
import { isAdminPanelRole } from "@/lib/admin-role";
import { authClient } from "@/lib/auth-client";
import {
  SIGN_IN_OTP_LENGTH,
  SIGN_IN_OTP_RESEND_COOLDOWN_SECONDS,
} from "@/lib/auth-otp";
import {
  DEFAULT_AUTH_CALLBACK_URL,
  getSafeAuthCallbackUrl,
} from "@/lib/auth-redirect";
import {
  DEFAULT_COUNTRY_CODE,
  formatPhoneNumber,
  needsDisplayName,
  normalizePhoneNumber,
} from "@/lib/phone";

type Step = "phone" | "code" | "name";
type ErrorField = "name" | "phone" | "code";

export type PhoneOtpFormProps = {
  callbackUrl?: string;
  /**
   * `sign-in`: find or create the account for this number and sign in.
   * `link`: attach the number to the signed-in account (no new session).
   */
  purpose?: "sign-in" | "link";
  /**
   * `upfront`: ask for the name alongside the phone (photographer join).
   * `if-new`: ask only after verifying, and only for brand-new accounts.
   * `never`: don't ask.
   */
  askName?: "upfront" | "if-new" | "never";
  namePlaceholder?: string;
  submitLabel?: string;
  /** Runs after verification (and name save) instead of the redirect. */
  onComplete?: () => void;
};

function getVerifyErrorMessage(error: { status?: number; code?: string }) {
  if (error.code === "PHONE_NUMBER_EXIST") {
    return "This number is already linked to another account. Log out and sign in with it instead.";
  }
  if (error.status === 403) {
    return "Too many wrong attempts. Request a new code.";
  }
  return "That code is incorrect or has expired.";
}

export function PhoneOtpForm({
  callbackUrl = DEFAULT_AUTH_CALLBACK_URL,
  purpose = "sign-in",
  askName = "if-new",
  namePlaceholder = "Your full name",
  submitLabel = "Continue",
  onComplete,
}: PhoneOtpFormProps) {
  const router = useRouter();
  const nameId = useId();
  const phoneId = useId();
  const codeId = useId();
  const codeInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<Step>("phone");
  const [name, setName] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState<{
    field: ErrorField;
    message: string;
  } | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSavingName, setIsSavingName] = useState(false);
  const [isRedirecting, setIsRedirecting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [verifiedRole, setVerifiedRole] = useState<string | null>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    // The name field (when asked upfront) autofocuses itself.
    if (step === "phone" && askName !== "upfront") {
      phoneInputRef.current?.focus();
    }
    if (step === "code") codeInputRef.current?.focus();
    if (step === "name") nameInputRef.current?.focus();
  }, [step, askName]);

  function finish(role: string | null = verifiedRole) {
    if (onComplete) {
      onComplete();
      return;
    }

    const safeCallbackUrl = getSafeAuthCallbackUrl(callbackUrl);
    const destination =
      safeCallbackUrl === DEFAULT_AUTH_CALLBACK_URL && isAdminPanelRole(role)
        ? "/admin"
        : safeCallbackUrl;

    setIsRedirecting(true);
    router.replace(destination);
    router.refresh();
  }

  async function saveName(value: string) {
    const { error: updateError } = await authClient.updateUser({
      name: value,
    });
    if (updateError) {
      toast.error("Couldn't save your name. You can change it later.");
    }
  }

  async function sendCode() {
    if (askName === "upfront" && !name.trim()) {
      setError({ field: "name", message: "Enter your name" });
      return;
    }

    const normalized = normalizePhoneNumber(phoneInput);
    if (!normalized) {
      setError({
        field: "phone",
        message: "Enter a valid 10-digit mobile number",
      });
      return;
    }

    setError(null);
    setIsSending(true);
    const { error: sendError } = await authClient.phoneNumber.sendOtp({
      phoneNumber: normalized,
    });
    setIsSending(false);

    if (sendError) {
      toast.error(
        sendError.status === 429
          ? "Too many attempts. Please wait a minute and try again."
          : "Couldn't send the WhatsApp code. Please try again.",
      );
      return;
    }

    setPhoneNumber(normalized);
    setCode("");
    setStep("code");
    setCooldown(SIGN_IN_OTP_RESEND_COOLDOWN_SECONDS);
    toast.success(`Code sent on WhatsApp to ${formatPhoneNumber(normalized)}`);
  }

  async function verifyCode(value: string) {
    if (value.length !== SIGN_IN_OTP_LENGTH || isVerifying) return;

    setError(null);
    setIsVerifying(true);
    const { data, error: verifyError } = await authClient.phoneNumber.verify({
      phoneNumber,
      code: value,
      ...(purpose === "link" ? { updatePhoneNumber: true } : {}),
    });

    if (verifyError || !data) {
      setIsVerifying(false);
      setCode("");
      codeInputRef.current?.focus();
      setError({
        field: "code",
        message: getVerifyErrorMessage(verifyError ?? {}),
      });
      return;
    }

    const user = data.user as { name?: string | null; role?: string | null };
    const role = user.role ?? null;
    setVerifiedRole(role);

    if (purpose === "sign-in") {
      posthog.capture("user_signed_in", { method: "phone_otp" });
    }

    if (needsDisplayName(user.name)) {
      if (askName === "upfront" && name.trim()) {
        await saveName(name.trim());
      } else if (askName === "if-new") {
        setIsVerifying(false);
        setStep("name");
        return;
      }
    }

    finish(role);
  }

  async function submitName() {
    if (!name.trim()) {
      setError({ field: "name", message: "Enter your name" });
      return;
    }

    setError(null);
    setIsSavingName(true);
    await saveName(name.trim());
    finish();
  }

  if (step === "name") {
    const isBusy = isSavingName || isRedirecting;

    return (
      <form
        className="space-y-6"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          void submitName();
        }}
      >
        <Field data-invalid={error?.field === "name"}>
          <FieldLabel htmlFor={nameId}>What should we call you?</FieldLabel>
          <FieldContent>
            <Input
              ref={nameInputRef}
              id={nameId}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={namePlaceholder}
              autoComplete="name"
              aria-invalid={error?.field === "name"}
              disabled={isBusy}
              className="h-12 text-base"
            />
          </FieldContent>
          {error?.field === "name" ? (
            <FieldErrorComponent errors={[{ message: error.message }]} />
          ) : (
            <FieldDescription>
              Photographers will see this when you contact them.
            </FieldDescription>
          )}
        </Field>

        <Button type="submit" disabled={isBusy} className="h-12 w-full">
          {isBusy ? "Finishing up..." : "Continue"}
        </Button>
      </form>
    );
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
            <FieldDescription className="flex items-center gap-1.5">
              <MessageCircle className="size-3.5 shrink-0 text-emerald-600" />
              Sent on WhatsApp to{" "}
              <span className="font-medium text-foreground">
                {formatPhoneNumber(phoneNumber)}
              </span>
            </FieldDescription>
          )}
        </Field>

        <Button
          type="submit"
          disabled={isBusy || code.length !== SIGN_IN_OTP_LENGTH}
          className="h-12 w-full"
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
              setStep("phone");
              setError(null);
            }}
            disabled={isBusy}
          >
            Change number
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
        {askName === "upfront" ? (
          <Field data-invalid={error?.field === "name"}>
            <FieldLabel htmlFor={nameId}>Full name</FieldLabel>
            <FieldContent>
              <Input
                id={nameId}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={namePlaceholder}
                autoComplete="name"
                autoFocus
                aria-invalid={error?.field === "name"}
                disabled={isSending}
                className="h-12 text-base"
              />
            </FieldContent>
            <FieldErrorComponent
              errors={
                error?.field === "name" ? [{ message: error.message }] : []
              }
            />
          </Field>
        ) : null}

        <Field data-invalid={error?.field === "phone"}>
          <FieldLabel htmlFor={phoneId}>WhatsApp number</FieldLabel>
          <FieldContent>
            <div className="flex h-12 items-stretch overflow-hidden rounded-lg border border-input transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 has-aria-invalid:border-destructive">
              <span className="flex items-center border-r border-input bg-muted/50 px-3 text-base font-medium text-foreground">
                {DEFAULT_COUNTRY_CODE}
              </span>
              <input
                ref={phoneInputRef}
                id={phoneId}
                type="tel"
                inputMode="numeric"
                value={phoneInput}
                onChange={(event) =>
                  setPhoneInput(event.target.value.replace(/[^\d\s+-]/g, ""))
                }
                placeholder="98765 43210"
                autoComplete="tel-national"
                maxLength={16}
                aria-invalid={error?.field === "phone"}
                disabled={isSending}
                className="min-w-0 flex-1 bg-transparent px-3 text-base tracking-wide outline-none placeholder:text-muted-foreground disabled:opacity-50"
              />
            </div>
          </FieldContent>
          {error?.field === "phone" ? (
            <FieldErrorComponent errors={[{ message: error.message }]} />
          ) : (
            <FieldDescription className="flex items-center gap-1.5">
              <MessageCircle className="size-3.5 shrink-0 text-emerald-600" />
              We&apos;ll send a 6-digit code on WhatsApp.
            </FieldDescription>
          )}
        </Field>
      </FieldGroup>

      <Button type="submit" disabled={isSending} className="h-12 w-full">
        {isSending ? "Sending code..." : submitLabel}
      </Button>
    </form>
  );
}
