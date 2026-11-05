"use client";

import { ShieldAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { authClient } from "@/lib/auth-client";
import { IMPERSONATION_RETURN_KEY } from "@/lib/impersonation";

/**
 * Always-visible strip while an admin is logged in as someone else, so it's
 * never mistaken for their own session and they can get back in one click.
 */
export function ImpersonationBanner() {
  const { data } = authClient.useSession();
  const [pending, setPending] = useState(false);

  if (!data?.session.impersonatedBy) return null;

  async function stop() {
    setPending(true);

    const { error } = await authClient.admin.stopImpersonating();

    if (error) {
      toast.error(error.message ?? "We couldn't end the session.");
      setPending(false);
      return;
    }

    const returnTo = sessionStorage.getItem(IMPERSONATION_RETURN_KEY);
    sessionStorage.removeItem(IMPERSONATION_RETURN_KEY);
    window.location.assign(
      returnTo?.startsWith("/admin") ? returnTo : "/admin/photographers",
    );
  }

  return (
    <div className="fixed inset-x-0 bottom-4 z-[100] flex justify-center px-4">
      <div className="flex max-w-full items-center gap-3 rounded-full bg-amber-500 py-1.5 pr-1.5 pl-4 text-sm text-amber-950 shadow-lg ring-1 ring-amber-600/40">
        <ShieldAlert className="size-4 shrink-0" />
        <p className="min-w-0 truncate">
          Logged in as <strong>{data.user.name}</strong>
          <span className="hidden sm:inline"> · {data.user.email}</span>
        </p>
        <button
          type="button"
          onClick={stop}
          disabled={pending}
          className="shrink-0 rounded-full bg-amber-950 px-3 py-1 text-xs font-medium text-white transition hover:bg-amber-900 disabled:opacity-60"
        >
          {pending ? "Returning…" : "Return to admin"}
        </button>
      </div>
    </div>
  );
}
