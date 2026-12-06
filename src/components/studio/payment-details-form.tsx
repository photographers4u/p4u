"use client";

import { ImageUp, Loader2, QrCode, Trash2 } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { maxImageUploadSizeBytes } from "@/lib/imagekit";
import { upiPayLink } from "@/lib/studio-invoice";

export type PaymentDetails = {
  upiId: string | null;
  upiName: string | null;
  upiQrUrl: string | null;
  bankDetails: string | null;
};

const UPI_PATTERN = /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$/;

/**
 * How clients pay this studio: UPI ID (we make the QR), their own QR image,
 * and/or bank details. Used in Settings and before the first invoice.
 */
export function PaymentDetailsForm({
  defaults,
  studioName,
  submitLabel = "Save payment details",
  onSaved,
  onCancel,
}: {
  defaults: PaymentDetails;
  studioName: string;
  submitLabel?: string;
  onSaved?: (details: PaymentDetails) => void;
  onCancel?: () => void;
}) {
  const ids = { upi: useId(), name: useId(), bank: useId() };
  const [details, setDetails] = useState(defaults);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  const upiValid = details.upiId ? UPI_PATTERN.test(details.upiId) : true;
  const hasAny = Boolean(
    (details.upiId && upiValid) || details.upiQrUrl || details.bankDetails,
  );

  // Live preview of the QR clients will scan (amount filled per invoice).
  useEffect(() => {
    if (details.upiQrUrl || !details.upiId || !upiValid) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(
      upiPayLink({
        upiId: details.upiId,
        payeeName: details.upiName || studioName,
        amount: 1,
        note: "Test",
      }),
      { margin: 1, width: 240 },
    ).then((url) => {
      if (!cancelled) setPreview(url);
    });
    return () => {
      cancelled = true;
    };
  }, [details.upiId, details.upiName, details.upiQrUrl, upiValid, studioName]);

  const set = <K extends keyof PaymentDetails>(
    key: K,
    value: PaymentDetails[K],
  ) => setDetails((current) => ({ ...current, [key]: value }));

  async function uploadQr(file: File) {
    if (file.size > maxImageUploadSizeBytes) {
      toast.error("Please choose an image under 8 MB.");
      return;
    }
    setUploading(true);
    try {
      const body = new FormData();
      body.set("file", file);
      body.set("uploadKind", "studioPaymentQr");
      const response = await fetch("/api/uploads/images", {
        method: "POST",
        body,
        credentials: "include",
      });
      const { errorMessage, payload } = await readApiResponse<{ url?: string }>(
        response,
      );
      if (!response.ok || !payload?.url) {
        toast.error(errorMessage ?? "Upload failed.");
        return;
      }
      set("upiQrUrl", payload.url);
    } catch {
      toast.error("Upload failed. Check your connection.");
    } finally {
      setUploading(false);
    }
  }

  async function save() {
    if (!upiValid) {
      toast.error("Check the UPI ID, e.g. name@okhdfcbank");
      return;
    }
    if (!hasAny) {
      toast.error("Add a UPI ID, a QR code or bank details.");
      return;
    }
    setSaving(true);
    try {
      const json = {
        upiId: details.upiId?.trim() || "",
        upiName: details.upiName?.trim() || "",
        upiQrUrl: details.upiQrUrl || "",
        bankDetails: details.bankDetails?.trim() || "",
      };
      const response = await apiClient.studio["payment-details"].$put({ json });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't save.");
        return;
      }
      toast.success("Payment details saved");
      onSaved?.(details);
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_168px]">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor={ids.upi}
              className="text-xs font-medium text-slate-700"
            >
              UPI ID
            </label>
            <Input
              id={ids.upi}
              value={details.upiId ?? ""}
              onChange={(e) => set("upiId", e.target.value.trim() || null)}
              placeholder="yourstudio@okhdfcbank"
              autoComplete="off"
              className="h-10"
              aria-invalid={!upiValid}
            />
            <p
              className={
                upiValid
                  ? "text-[11px] text-muted-foreground"
                  : "text-[11px] text-red-600"
              }
            >
              {upiValid
                ? "Clients scan a QR with the exact amount filled in."
                : "That doesn't look like a UPI ID (name@bank)."}
            </p>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor={ids.name}
              className="text-xs font-medium text-slate-700"
            >
              Name on UPI
            </label>
            <Input
              id={ids.name}
              value={details.upiName ?? ""}
              onChange={(e) => set("upiName", e.target.value || null)}
              placeholder={studioName}
              className="h-10"
            />
          </div>
        </div>

        {/* QR: their own upload, or a preview of the generated one */}
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-slate-300 p-3 text-center">
          {details.upiQrUrl ? (
            <>
              {/* biome-ignore lint/performance/noImgElement: user-uploaded QR */}
              <img
                src={details.upiQrUrl}
                alt="Your UPI QR"
                className="size-32 rounded-md object-contain"
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => set("upiQrUrl", null)}
              >
                <Trash2 />
                Remove
              </Button>
            </>
          ) : preview ? (
            <>
              {/* biome-ignore lint/performance/noImgElement: data-URL preview */}
              <img src={preview} alt="QR preview" className="size-32" />
              <p className="text-[11px] text-muted-foreground">
                Made from your UPI ID
              </p>
            </>
          ) : (
            <div className="flex size-32 flex-col items-center justify-center gap-1 text-muted-foreground">
              <QrCode className="size-8" />
              <span className="text-[11px]">
                Add a UPI ID or upload your QR
              </span>
            </div>
          )}
          <label className="cursor-pointer text-xs font-medium text-primary hover:underline">
            {uploading ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="size-3 animate-spin" /> Uploading…
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <ImageUp className="size-3.5" />
                {details.upiQrUrl ? "Change QR" : "Upload my QR"}
              </span>
            )}
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void uploadQr(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={ids.bank}
          className="text-xs font-medium text-slate-700"
        >
          Bank details{" "}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea
          id={ids.bank}
          value={details.bankDetails ?? ""}
          onChange={(e) =>
            set("bankDetails", e.target.value.slice(0, 500) || null)
          }
          rows={3}
          placeholder={"Bank name · Account number · IFSC\nAccount holder name"}
        />
      </div>

      <p className="text-xs text-muted-foreground">
        Shown on every invoice and its PDF. Money goes straight to you; P4U
        never touches it.
      </p>

      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button
          type="button"
          onClick={save}
          disabled={saving || uploading || !hasAny}
        >
          {saving && <Loader2 className="animate-spin" />}
          {submitLabel}
        </Button>
      </div>
    </div>
  );
}
