"use client";

import { LogIn } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { authClient } from "@/lib/auth-client";
import { IMPERSONATION_RETURN_KEY } from "@/lib/impersonation";

/**
 * Lets an admin sign in as a photographer to see exactly what they see
 * (Studio, profile, portfolio). The admin's own session is kept aside and
 * restored from the banner's "Return to admin" button.
 */
export function AdminImpersonateButton({
  userId,
  photographerName,
  size = "sm",
  variant = "ghost",
  className,
}: {
  userId: string;
  photographerName: string | null;
  size?: React.ComponentProps<typeof Button>["size"];
  variant?: React.ComponentProps<typeof Button>["variant"];
  className?: string;
}) {
  const [pending, setPending] = useState(false);
  const name = photographerName || "this photographer";

  async function impersonate() {
    setPending(true);

    const { error } = await authClient.admin.impersonateUser({ userId });

    if (error) {
      toast.error(error.message ?? "We couldn't log you in as them.");
      setPending(false);
      return;
    }

    sessionStorage.setItem(
      IMPERSONATION_RETURN_KEY,
      window.location.pathname + window.location.search,
    );
    // Full reload so every server component re-reads the swapped session.
    window.location.assign("/studio");
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          size={size}
          variant={variant}
          className={className}
        >
          <LogIn />
          Log in as
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Log in as {name}?</AlertDialogTitle>
          <AlertDialogDescription>
            You'll see their Studio and profile exactly as they do, and any
            change you make is saved to their account. The session ends after
            one hour, or when you click "Return to admin".
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={impersonate} disabled={pending}>
            {pending ? "Logging in…" : "Log in as them"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
