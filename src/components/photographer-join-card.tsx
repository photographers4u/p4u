"use client";

import { ArrowRight, BadgeCheck, MessageCircle } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PhoneOtpForm } from "@/components/forms/phone-otp";
import { authClient } from "@/lib/auth-client";
import { PHOTOGRAPHER_SIGNUP_CALLBACK_URL } from "@/lib/auth-redirect";
import { formatPhoneNumber } from "@/lib/phone";

export type PhotographerJoinState =
  | { kind: "signed-out" }
  | { kind: "needs-phone"; name: string }
  | { kind: "ready"; name: string; phoneNumber: string };

/**
 * Step 1 of photographer onboarding: a WhatsApp-verified phone number, which
 * is the photographer's primary contact. Hands over to `/onboarding` (role +
 * Studio) and from there to profile setup.
 */
export function PhotographerJoinCard({
  state,
}: {
  state: PhotographerJoinState;
}) {
  return (
    <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_24px_60px_-30px_rgba(15,23,42,0.35)] sm:p-8">
      <StepIndicator />

      {state.kind === "ready" ? (
        <ReadyState name={state.name} phoneNumber={state.phoneNumber} />
      ) : (
        <>
          <h2 className="mt-5 text-xl font-semibold text-slate-950 sm:text-2xl">
            {state.kind === "signed-out"
              ? "Verify your WhatsApp number"
              : `Hi ${state.name}, add your WhatsApp number`}
          </h2>
          <p className="mt-1.5 text-sm leading-6 text-slate-600">
            Clients reach you here, so we verify it right away. It also becomes
            how you log in, with no password to remember.
          </p>

          <div className="mt-6">
            <PhoneOtpForm
              callbackUrl={PHOTOGRAPHER_SIGNUP_CALLBACK_URL}
              purpose={state.kind === "signed-out" ? "sign-in" : "link"}
              askName={state.kind === "signed-out" ? "upfront" : "never"}
              namePlaceholder="Your name or studio name"
              submitLabel="Send code on WhatsApp"
            />
          </div>

          {state.kind === "signed-out" ? (
            <p className="mt-6 text-center text-sm text-slate-600">
              Already listed with us?{" "}
              <Link
                href={
                  `/login?callbackUrl=${encodeURIComponent("/studio")}` as Route
                }
                className="font-medium text-slate-900 underline underline-offset-4"
              >
                Log in
              </Link>
            </p>
          ) : (
            <SwitchAccount />
          )}
        </>
      )}

      <p className="mt-6 border-t border-slate-100 pt-4 text-center text-xs leading-5 text-slate-500">
        By continuing you agree to our{" "}
        <Link href="/terms" className="underline underline-offset-4">
          Terms
        </Link>{" "}
        and{" "}
        <Link href="/privacy-policy" className="underline underline-offset-4">
          Privacy Policy
        </Link>
        . We&apos;ll only message you about your account and enquiries.
      </p>
    </div>
  );
}

function StepIndicator() {
  const steps = ["Verify phone", "Your profile", "Portfolio"];

  return (
    <ol className="flex items-center gap-2 text-xs font-medium">
      {steps.map((label, index) => (
        <li key={label} className="flex items-center gap-2">
          <span
            className={
              index === 0
                ? "flex items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-primary-foreground"
                : "flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-slate-500"
            }
          >
            <span>{index + 1}</span>
            <span className={index === 0 ? "" : "max-sm:hidden"}>{label}</span>
          </span>
          {index < steps.length - 1 ? (
            <span aria-hidden className="h-px w-3 bg-slate-200 sm:w-5" />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function ReadyState({
  name,
  phoneNumber,
}: {
  name: string;
  phoneNumber: string;
}) {
  return (
    <>
      <h2 className="mt-5 text-xl font-semibold text-slate-950 sm:text-2xl">
        You&apos;re all set, {name}
      </h2>
      <div className="mt-4 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3">
        <MessageCircle className="size-5 shrink-0 text-emerald-600" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-slate-900">
            {formatPhoneNumber(phoneNumber)}
          </p>
          <p className="text-xs text-slate-600">WhatsApp number verified</p>
        </div>
        <BadgeCheck className="size-5 shrink-0 text-emerald-600" />
      </div>

      {/* /onboarding converts the account on visit, so never prefetch it. */}
      <Link
        href={PHOTOGRAPHER_SIGNUP_CALLBACK_URL as Route}
        prefetch={false}
        className="mt-6 flex h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
      >
        Continue to your profile
        <ArrowRight className="size-4" />
      </Link>

      <SwitchAccount />
    </>
  );
}

function SwitchAccount() {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = useState(false);

  return (
    <p className="mt-5 text-center text-sm text-slate-600">
      Not you?{" "}
      <button
        type="button"
        disabled={isSigningOut}
        onClick={async () => {
          setIsSigningOut(true);
          await authClient.signOut();
          router.refresh();
          setIsSigningOut(false);
        }}
        className="font-medium text-slate-900 underline underline-offset-4 disabled:opacity-60"
      >
        {isSigningOut ? "Logging out..." : "Use a different account"}
      </button>
    </p>
  );
}
