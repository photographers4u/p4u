"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

type CashfreeSdk = {
  subscriptionsCheckout: (options: {
    subsSessionId: string;
    redirectTarget: "_self" | "_blank";
  }) => Promise<{ error?: { message?: string } } | undefined>;
};

declare global {
  interface Window {
    Cashfree?: (options: { mode: "sandbox" | "production" }) => CashfreeSdk;
  }
}

/** Loads Cashfree's checkout script once. */
export function loadCashfree(): Promise<NonNullable<Window["Cashfree"]>> {
  if (window.Cashfree) return Promise.resolve(window.Cashfree);
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    script.async = true;
    script.onload = () =>
      window.Cashfree
        ? resolve(window.Cashfree)
        : reject(new Error("Payments did not load"));
    script.onerror = () => reject(new Error("Payments did not load"));
    document.head.appendChild(script);
  });
}

/**
 * Starts UPI Autopay for a plan. Cashfree's subscription checkout opens
 * full page (it ignores popups) and comes back to /studio/billing?autopay=.
 */
export function CheckoutButton({
  planId,
  label,
  variant = "default",
}: {
  planId: string;
  label: string;
  variant?: "default" | "outline";
}) {
  const [busy, setBusy] = useState(false);

  async function start() {
    setBusy(true);
    try {
      const response = await apiClient.studio.billing.checkout.$post({
        json: { planId },
      });
      const { payload, errorMessage } = await readApiResponse<{
        sessionId: string;
        mode: "sandbox" | "production";
      }>(response);
      if (!response.ok || !payload) {
        toast.error(errorMessage ?? "Couldn't start the payment.");
        setBusy(false);
        return;
      }
      const Cashfree = await loadCashfree();
      const result = await Cashfree({
        mode: payload.mode,
      }).subscriptionsCheckout({
        subsSessionId: payload.sessionId,
        redirectTarget: "_self",
      });
      if (result?.error) {
        toast.error(result.error.message ?? "Payment was not completed.");
        setBusy(false);
      }
      // Otherwise the page is leaving for Cashfree.
    } catch {
      toast.error("Couldn't open payments. Please try again.");
      setBusy(false);
    }
  }

  return (
    <Button
      className="w-full"
      variant={variant}
      onClick={() => void start()}
      disabled={busy}
    >
      {busy ? <Loader2 className="size-4 animate-spin" /> : null}
      {busy ? "Opening UPI Autopay…" : label}
    </Button>
  );
}

/**
 * Back from Cashfree (?autopay=...): ask for the status, then keep checking
 * while the bank approves. INITIALIZED after the redirect means the person
 * closed or cancelled the approval.
 */
/**
 * A checkout still waiting on approval: re-checks Cashfree every few seconds
 * (the photographer may approve in their UPI app without coming back through
 * the return link, and webhooks can lag), and switches the page over once
 * the mandate is active.
 */
export function PendingCheckoutWatcher({
  gatewayId,
  children,
}: {
  gatewayId: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  useEffect(() => {
    let stopped = false;
    let tries = 0;
    async function check() {
      tries += 1;
      try {
        const response = await apiClient.studio.billing.checkout[
          ":gatewayId"
        ].refresh.$post({ param: { gatewayId } });
        const { payload } = await readApiResponse<{
          status: string;
          gatewayStatus: string | null;
        }>(response);
        if (stopped) return;
        if (payload?.status === "trialing" || payload?.status === "active") {
          toast.success("UPI Autopay is set up. Your plan is on!");
          router.refresh();
          return;
        }
      } catch {
        // Network blip: try again on the next tick.
      }
      // Every 5 s for 10 minutes, then leave it to the webhook / daily check.
      if (!stopped && tries < 120) setTimeout(() => void check(), 5000);
    }
    void check();
    return () => {
      stopped = true;
    };
  }, [gatewayId, router]);
  return <>{children}</>;
}

export function CheckoutReturn({ gatewayId }: { gatewayId: string }) {
  const router = useRouter();
  const [state, setState] = useState<
    "checking" | "waiting" | "done" | "failed"
  >("checking");
  const tries = useRef(0);

  useEffect(() => {
    let stopped = false;
    async function check() {
      tries.current += 1;
      try {
        const response = await apiClient.studio.billing.checkout[
          ":gatewayId"
        ].refresh.$post({ param: { gatewayId } });
        const { payload } = await readApiResponse<{
          status: string;
          gatewayStatus: string | null;
        }>(response);
        if (stopped) return;
        if (payload?.status === "trialing" || payload?.status === "active") {
          setState("done");
          toast.success("UPI Autopay is set up. Pro is on!");
          router.replace("/studio/billing");
          router.refresh();
          return;
        }
        if (
          payload?.gatewayStatus === "BANK_APPROVAL_PENDING" &&
          tries.current < 40
        ) {
          setState("waiting");
          setTimeout(() => void check(), 3000);
          return;
        }
        if (payload?.gatewayStatus === "INITIALIZED" && tries.current < 3) {
          // Cashfree can take a moment after the redirect.
          setTimeout(() => void check(), 2000);
          return;
        }
        setState("failed");
      } catch {
        if (!stopped) setState("failed");
      }
    }
    void check();
    return () => {
      stopped = true;
    };
  }, [gatewayId, router]);

  if (state === "done") return null;
  return (
    <div
      aria-live="polite"
      className={
        state === "failed"
          ? "rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800"
          : "flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 p-4 text-sm text-sky-800"
      }
    >
      {state === "failed" ? (
        <>
          UPI Autopay wasn't approved, so nothing was charged. You can try again
          below.
          <Button
            variant="link"
            className="h-auto px-1 text-amber-900"
            onClick={() => {
              router.replace("/studio/billing");
              router.refresh();
            }}
          >
            Dismiss
          </Button>
        </>
      ) : (
        <>
          <Loader2 className="size-4 animate-spin" />
          {state === "waiting"
            ? "Waiting for your bank to approve UPI Autopay…"
            : "Checking your payment…"}
        </>
      )}
    </div>
  );
}

export function CancelPlanButton({ until }: { until: string | null }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    try {
      const response = await apiClient.studio.billing.cancel.$post({
        json: { reason: reason.trim() || null },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't cancel.");
        return;
      }
      toast.success("UPI Autopay stopped. No more debits.");
      setOpen(false);
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          Cancel plan
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <div className="space-y-1">
          <DialogTitle>Cancel your plan?</DialogTitle>
          <DialogDescription>
            We stop UPI Autopay now, so nothing more is debited.
            {until ? ` You keep Pro until ${until}.` : ""}
          </DialogDescription>
        </div>
        <Textarea
          aria-label="Why are you cancelling? (optional)"
          placeholder="Why are you cancelling? (optional)"
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Keep plan
          </Button>
          <Button
            variant="destructive"
            onClick={() => void cancel()}
            disabled={busy}
          >
            {busy ? "Cancelling…" : "Cancel plan"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
