import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Payment submitted",
  robots: { index: false, follow: false },
};

// Opens the installed app on its billing screen; Play Store if it's missing.
const APP_LINK =
  "intent://app/billing#Intent;scheme=p4u;package=com.photographers4u.app;end";

/** Where Cashfree returns after an app checkout. Needs no login. */
export default function AutopayDonePage() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">
      <CheckCircle2 className="size-12 text-emerald-600" />
      <h1 className="font-semibold text-xl">Payment submitted</h1>
      <p className="max-w-sm text-muted-foreground text-sm">
        Go back to the Photographers4U app. Your plan updates there as soon as
        your bank confirms UPI Autopay.
      </p>
      <a
        href={APP_LINK}
        className="rounded-full bg-primary px-6 py-3 font-medium text-primary-foreground text-sm"
      >
        Open the app
      </a>
    </main>
  );
}
