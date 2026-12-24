"use client";

import { Plus } from "lucide-react";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  FormField,
  NONE,
  readOptionalSelect,
  readText,
  SelectField,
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
import { apiClient } from "@/lib/api-client";

export function NewSheetButton({
  projects,
  disabled,
}: {
  projects: { id: string; name: string; clientName: string }[];
  disabled?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, isPending } = useStudioAction();

  async function submit(data: FormData) {
    const limit = readText(data, "selectionLimit");
    await run<{ id: string; existing: boolean }>(
      () =>
        apiClient.studio["contact-sheets"].$post({
          json: {
            title: readText(data, "title"),
            clientName: readText(data, "clientName"),
            clientPhone: readText(data, "clientPhone"),
            clientEmail: readText(data, "clientEmail") || null,
            projectId: readOptionalSelect(data, "projectId"),
            watermark: data.get("watermark") === "on",
            selectionLimit: limit ? Number(limit) : null,
            pin: readText(data, "pin") || null,
          },
        }),
      {
        onSuccess: ({ id, existing }) => {
          if (existing) {
            toast.info(
              "This client already has a Contact Sheet. Add the new photos as a new set.",
            );
          }
          setOpen(false);
          router.push(`/studio/contact-sheets/${id}` as Route);
        },
      },
    );
  }

  return (
    <>
      <Button onClick={() => setOpen(true)} disabled={disabled}>
        <Plus />
        New Contact Sheet
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg sm:max-w-lg">
          <div>
            <DialogTitle>New Contact Sheet</DialogTitle>
            <DialogDescription className="mt-1.5">
              One private link per client. They heart the photos they want; you
              get the originals in one zip.
            </DialogDescription>
          </div>
          <form action={submit} className="grid gap-3 sm:grid-cols-2">
            <FormField label="Title" required className="sm:col-span-2">
              {(id) => (
                <Input
                  id={id}
                  name="title"
                  required
                  maxLength={120}
                  placeholder="Priya & Arjun wedding"
                />
              )}
            </FormField>
            <FormField label="Client name" required>
              {(id) => (
                <Input id={id} name="clientName" required maxLength={120} />
              )}
            </FormField>
            <FormField label="Client WhatsApp" required>
              {(id) => (
                <Input
                  id={id}
                  name="clientPhone"
                  required
                  inputMode="tel"
                  placeholder="98765 43210"
                />
              )}
            </FormField>
            <FormField
              label="Client email"
              hint="We email them when finals are ready."
            >
              {(id) => <Input id={id} name="clientEmail" type="email" />}
            </FormField>
            {projects.length ? (
              <SelectField
                name="projectId"
                label="Project"
                noneLabel="No project"
                defaultValue={NONE}
                options={projects.map((p) => ({
                  value: p.id,
                  label: `${p.name} · ${p.clientName}`,
                }))}
              />
            ) : (
              <div />
            )}
            <FormField label="Selection limit" hint="Blank = no limit.">
              {(id) => (
                <Input
                  id={id}
                  name="selectionLimit"
                  type="number"
                  min={1}
                  max={10000}
                  placeholder="e.g. 200"
                />
              )}
            </FormField>
            <FormField
              label="PIN"
              hint="Optional 4 digits. Share it separately."
            >
              {(id) => (
                <Input
                  id={id}
                  name="pin"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  placeholder="1234"
                />
              )}
            </FormField>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input
                type="checkbox"
                name="watermark"
                defaultChecked
                className="size-4 accent-primary"
              />
              Watermark previews with my studio name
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
                {isPending ? "Creating…" : "Create"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
