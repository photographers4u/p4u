"use client";

import { BadgeCheck, Check, Copy, Smartphone } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

/** "Pay with UPI app" (phones) and "copy UPI ID" buttons. */
export function UpiPayButtons({
  upiLink,
  upiId,
}: {
  upiLink: string | null;
  upiId: string | null;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {upiLink && (
        <Button asChild className="flex-1 sm:hidden">
          <a href={upiLink}>
            <Smartphone />
            Pay with UPI app
          </a>
        </Button>
      )}
      {upiId && (
        <Button
          variant="outline"
          className="flex-1"
          onClick={async () => {
            await navigator.clipboard.writeText(upiId);
            toast.success("UPI ID copied");
          }}
        >
          <Copy />
          Copy UPI ID
        </Button>
      )}
    </div>
  );
}

/** The client says they've paid; the studio confirms before it counts. */
export function InvoicePaidClaim({
  token,
  claimed,
}: {
  token: string;
  claimed: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reference, setReference] = useState("");
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);

  if (claimed) {
    return (
      <p className="flex items-center gap-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        <BadgeCheck className="size-4 shrink-0" />
        Thanks! We've told them you paid. They'll confirm once it shows in their
        account.
      </p>
    );
  }

  if (!open) {
    return (
      <Button
        variant="outline"
        className="w-full"
        onClick={() => setOpen(true)}
      >
        <Check />
        I've paid
      </Button>
    );
  }

  async function submit() {
    setPending(true);
    try {
      const response = await apiClient["studio-public"].invoices[
        ":token"
      ].paid.$post({
        param: { token },
        json: {
          reference: reference.trim() || null,
          note: note.trim() || null,
        },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Something went wrong.");
        return;
      }
      toast.success("Thanks! Your photographer has been told.");
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <Input
        value={reference}
        onChange={(e) => setReference(e.target.value.slice(0, 80))}
        placeholder="UPI reference / UTR (helps them find it)"
        className="h-11"
        autoFocus
      />
      <Textarea
        value={note}
        onChange={(e) => setNote(e.target.value.slice(0, 300))}
        rows={2}
        placeholder="Anything to add? (optional)"
      />
      <div className="flex gap-2">
        <Button variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
        <Button className="flex-1" disabled={pending} onClick={submit}>
          Tell them I've paid
        </Button>
      </div>
    </div>
  );
}
