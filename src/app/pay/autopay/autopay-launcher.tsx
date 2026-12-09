"use client";

import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { loadCashfree } from "@/components/studio/billing-actions";

export function AutopayLauncher({
  sessionId,
  mode,
}: {
  sessionId: string;
  mode: "sandbox" | "production";
}) {
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    loadCashfree()
      .then((Cashfree) =>
        Cashfree({ mode }).subscriptionsCheckout({
          subsSessionId: sessionId,
          redirectTarget: "_self",
        }),
      )
      .then((result) => {
        if (result?.error) {
          setError(result.error.message ?? "Payment was not completed.");
        }
      })
      .catch(() => setError("Couldn't open payments. Please try again."));
  }, [sessionId, mode]);

  if (error) {
    return (
      <p className="text-center text-sm">
        {error} Go back to the app to try again.
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 text-muted-foreground text-sm">
      <Loader2 className="size-4 animate-spin" />
      Opening UPI Autopay…
    </p>
  );
}
