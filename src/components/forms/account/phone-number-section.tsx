"use client";

import { BadgeCheck, MessageCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { PhoneOtpForm } from "@/components/forms/phone-otp";
import { Button } from "@/components/ui/button";
import { formatPhoneNumber } from "@/lib/phone";

/**
 * WhatsApp number on the account: the primary sign-in method. Accounts
 * created with email before phone sign-in existed add it here.
 */
export function PhoneNumberSection({
  phoneNumber,
  phoneNumberVerified,
}: {
  phoneNumber: string | null;
  phoneNumberVerified: boolean;
}) {
  const router = useRouter();
  const hasVerifiedNumber = Boolean(phoneNumber && phoneNumberVerified);
  const [isEditing, setIsEditing] = useState(!hasVerifiedNumber);

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <MessageCircle className="size-4 text-emerald-600" />
            WhatsApp number
          </h3>
          <p className="mt-1 text-sm text-slate-600">
            {hasVerifiedNumber
              ? "You log in with codes sent to this number."
              : "Add your number to log in with a WhatsApp code, no password needed."}
          </p>
        </div>

        {hasVerifiedNumber && !isEditing ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsEditing(true)}
          >
            Change
          </Button>
        ) : null}
      </div>

      {hasVerifiedNumber && !isEditing ? (
        <p className="mt-4 flex items-center gap-2 text-base font-medium text-slate-900">
          {formatPhoneNumber(phoneNumber)}
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
            <BadgeCheck className="size-3.5" />
            Verified
          </span>
        </p>
      ) : (
        <div className="mt-4 max-w-md">
          <PhoneOtpForm
            purpose="link"
            askName="never"
            submitLabel="Send code on WhatsApp"
            onComplete={() => {
              toast.success("WhatsApp number verified.");
              setIsEditing(false);
              router.refresh();
            }}
          />
          {hasVerifiedNumber ? (
            <button
              type="button"
              onClick={() => setIsEditing(false)}
              className="mt-3 text-sm text-slate-600 underline-offset-4 hover:underline"
            >
              Cancel
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
