"use client";

import {
  Archive,
  Check,
  Copy,
  Download,
  Loader2,
  MessageCircle,
  PackageCheck,
  RotateCcw,
  Settings2,
  Trash2,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  FormField,
  readText,
  useStudioAction,
} from "@/components/studio/studio-form";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { formatBytes, lightroomFilter } from "@/lib/contact-sheet";
import { whatsappLink } from "@/lib/studio";

type Zip = {
  status: "building" | "ready" | "failed";
  files: number;
  bytes: number | null;
  finishedAt: string | Date | null;
  error: string | null;
} | null;

function useCopy() {
  const [copied, setCopied] = useState(false);
  return {
    copied,
    copy: async (text: string, message = "Copied") => {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast.success(message);
      setTimeout(() => setCopied(false), 1500);
    },
  };
}

/** Link + WhatsApp share (the PIN goes in a separate message). */
export function ShareSheet({
  url,
  pin,
  clientName,
  clientPhone,
  studioName,
}: {
  url: string;
  pin: string | null;
  clientName: string;
  clientPhone: string;
  studioName: string;
}) {
  const link = useCopy();
  const pinCopy = useCopy();
  const text = `Hi ${clientName}, your photos from ${studioName} are ready to pick. Tap the ❤️ on the ones you love, then press Submit:\n${url}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="max-w-full truncate rounded-md bg-slate-100 px-2 py-1 text-xs">
        {url}
      </code>
      <Button
        size="sm"
        variant="outline"
        onClick={() => void link.copy(url, "Link copied")}
      >
        {link.copied ? <Check /> : <Copy />}
        Copy link
      </Button>
      <Button size="sm" asChild>
        <a
          href={whatsappLink(clientPhone, text)}
          target="_blank"
          rel="noreferrer"
        >
          <MessageCircle />
          Send on WhatsApp
        </a>
      </Button>
      {pin ? (
        <Button
          size="sm"
          variant="ghost"
          onClick={() =>
            void pinCopy.copy(pin, "PIN copied. Send it separately.")
          }
        >
          {pinCopy.copied ? <Check /> : <Copy />}
          PIN {pin}
        </Button>
      ) : null}
    </div>
  );
}

export function SheetSettingsButton({
  sheetId,
  initial,
}: {
  sheetId: string;
  initial: {
    title: string;
    clientName: string;
    clientEmail: string | null;
    watermark: boolean;
    selectionLimit: number | null;
    pin: string | null;
    message: string | null;
  };
}) {
  const [open, setOpen] = useState(false);
  const { run, isPending } = useStudioAction();

  async function submit(data: FormData) {
    const limit = readText(data, "selectionLimit");
    const ok = await run(
      () =>
        apiClient.studio["contact-sheets"][":id"].$patch({
          param: { id: sheetId },
          json: {
            title: readText(data, "title"),
            clientName: readText(data, "clientName"),
            clientEmail: readText(data, "clientEmail") || null,
            watermark: data.get("watermark") === "on",
            selectionLimit: limit ? Number(limit) : null,
            pin: readText(data, "pin") || null,
            message: readText(data, "message") || null,
          },
        }),
      { success: "Saved" },
    );
    if (ok) setOpen(false);
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Settings2 />
        Settings
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg sm:max-w-lg">
          <DialogTitle>Contact Sheet settings</DialogTitle>
          <form action={submit} className="grid gap-3 sm:grid-cols-2">
            <FormField label="Title" required className="sm:col-span-2">
              {(id) => (
                <Input
                  id={id}
                  name="title"
                  defaultValue={initial.title}
                  required
                />
              )}
            </FormField>
            <FormField label="Client name" required>
              {(id) => (
                <Input
                  id={id}
                  name="clientName"
                  defaultValue={initial.clientName}
                  required
                />
              )}
            </FormField>
            <FormField label="Client email">
              {(id) => (
                <Input
                  id={id}
                  name="clientEmail"
                  type="email"
                  defaultValue={initial.clientEmail ?? ""}
                />
              )}
            </FormField>
            <FormField label="Selection limit" hint="Blank = no limit.">
              {(id) => (
                <Input
                  id={id}
                  name="selectionLimit"
                  type="number"
                  min={1}
                  defaultValue={initial.selectionLimit ?? ""}
                />
              )}
            </FormField>
            <FormField label="PIN" hint="Changing it signs the client out.">
              {(id) => (
                <Input
                  id={id}
                  name="pin"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  defaultValue={initial.pin ?? ""}
                />
              )}
            </FormField>
            <FormField label="Note to the client" className="sm:col-span-2">
              {(id) => (
                <Textarea
                  id={id}
                  name="message"
                  rows={3}
                  maxLength={600}
                  defaultValue={initial.message ?? ""}
                  placeholder="Pick up to 200 favourites for the album by Sunday."
                />
              )}
            </FormField>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                name="watermark"
                defaultChecked={initial.watermark}
                className="size-4 accent-primary"
              />
              Watermark previews (applies to photos uploaded from now on)
            </label>
            <div className="flex justify-end gap-2 sm:col-span-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                Save
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Reopen / close / mark delivered / delete. */
export function SheetStatusActions({
  sheetId,
  status,
  hasEdits,
}: {
  sheetId: string;
  status: "selecting" | "submitted" | "delivered" | "closed";
  hasEdits: boolean;
}) {
  const router = useRouter();
  const { run, isPending } = useStudioAction();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const sheet = apiClient.studio["contact-sheets"][":id"];
  const param = { param: { id: sheetId } };

  return (
    <div className="flex flex-wrap gap-2">
      {status !== "selecting" ? (
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          onClick={() =>
            void run(() => sheet.reopen.$post(param), {
              success:
                status === "closed"
                  ? "Reopened"
                  : "Reopened: the client can change their picks again.",
            })
          }
        >
          <RotateCcw />
          {status === "closed" ? "Reopen" : "Reopen selection"}
        </Button>
      ) : null}
      {hasEdits && status !== "delivered" && status !== "closed" ? (
        <Button
          size="sm"
          disabled={isPending}
          onClick={() =>
            void run(() => sheet.deliver.$post(param), {
              success: "Finals are live on the client's link.",
            })
          }
        >
          <PackageCheck />
          Deliver finals
        </Button>
      ) : null}
      {status !== "closed" ? (
        <Button
          size="sm"
          variant="ghost"
          disabled={isPending}
          onClick={() =>
            void run(() => sheet.close.$post(param), { success: "Closed" })
          }
        >
          <Archive />
          Close
        </Button>
      ) : null}
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive"
        onClick={() => setConfirmDelete(true)}
      >
        <Trash2 />
        Delete
      </Button>
      <Dialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <DialogContent className="max-w-md sm:max-w-md">
          <DialogTitle>Delete this Contact Sheet?</DialogTitle>
          <DialogDescription>
            Every original, edit and the client's picks are deleted for good.
            The link stops working.
          </DialogDescription>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmDelete(false)}>
              Keep
            </Button>
            <Button
              variant="destructive"
              disabled={isPending}
              onClick={() =>
                void run(() => sheet.$delete(param), {
                  success: "Deleted",
                  onSuccess: () => router.push("/studio/contact-sheets"),
                })
              }
            >
              Delete everything
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Builds a zip on the worker, polls, then offers the download. */
export function ZipButton({
  sheetId,
  which,
  zip,
  label,
}: {
  sheetId: string;
  which: "selected" | "finals";
  zip: Zip;
  label: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const building = zip?.status === "building";

  useEffect(() => {
    if (!building) return;
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [building, router]);

  async function build() {
    setBusy(true);
    try {
      const response = await apiClient.studio["contact-sheets"][
        ":id"
      ].zip.$post({
        param: { id: sheetId },
        json: { which },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) toast.error(errorMessage ?? "Couldn't start the zip.");
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  if (building) {
    return (
      <Button size="sm" variant="outline" disabled>
        <Loader2 className="animate-spin" />
        Zipping {zip.files} files…
      </Button>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      {zip?.status === "ready" ? (
        <Button size="sm" asChild>
          <a href={`/api/studio/contact-sheets/${sheetId}/zip/${which}`}>
            <Download />
            Download zip ({zip.files}
            {zip.bytes ? ` · ${formatBytes(zip.bytes)}` : ""})
          </a>
        </Button>
      ) : null}
      <Button
        size="sm"
        variant={zip?.status === "ready" ? "ghost" : "default"}
        disabled={busy}
        onClick={() => void build()}
      >
        {busy ? <Loader2 className="animate-spin" /> : <Download />}
        {zip?.status === "ready" ? "Rebuild" : label}
      </Button>
      {zip?.status === "failed" ? (
        <span className="text-xs text-red-600">
          {zip.error ?? "Zip failed."} Try again.
        </span>
      ) : null}
    </div>
  );
}

export function CopyFilenamesButton({ filenames }: { filenames: string[] }) {
  const { copied, copy } = useCopy();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={!filenames.length}
      onClick={() =>
        void copy(
          lightroomFilter(filenames),
          "Copied. Paste into Lightroom's Library Filter → Text → Filename.",
        )
      }
    >
      {copied ? <Check /> : <Copy />}
      Copy filenames (Lightroom)
    </Button>
  );
}
