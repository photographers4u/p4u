"use client";

import { Check, ExternalLink, Loader2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { WhatsAppGlyph } from "@/components/brand-icons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { useStudioAction } from "./studio-form";

/** Inline-editable WhatsApp group link on a project's Overview tab. */
export function ProjectWhatsappGroupField({
  projectId,
  url: savedUrl,
}: {
  projectId: string;
  url: string | null;
}) {
  const id = useId();
  const { run, isPending } = useStudioAction();
  const [value, setValue] = useState(savedUrl ?? "");

  useEffect(() => setValue(savedUrl ?? ""), [savedUrl]);

  const dirty = value.trim() !== (savedUrl ?? "");

  function save() {
    if (!dirty || isPending) return;
    void run(
      () =>
        apiClient.studio.projects[":id"]["whatsapp-group"].$patch({
          param: { id: projectId },
          json: { url: value },
        }),
      { success: value.trim() ? "WhatsApp group saved" : "Group link removed" },
    );
  }

  return (
    <div>
      <label
        htmlFor={id}
        className="text-[11px] font-semibold uppercase tracking-wider text-slate-500"
      >
        WhatsApp group
      </label>
      <div className="mt-1.5 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <WhatsAppGlyph className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-emerald-600" />
          <Input
            id={id}
            type="url"
            inputMode="url"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                save();
              }
              if (e.key === "Escape") setValue(savedUrl ?? "");
            }}
            placeholder="https://chat.whatsapp.com/…"
            maxLength={200}
            autoComplete="off"
            className="h-10 bg-slate-50/60 pl-9"
          />
        </div>
        {dirty ? (
          <Button
            type="button"
            className="h-10"
            onClick={save}
            disabled={isPending}
          >
            {isPending ? <Loader2 className="animate-spin" /> : <Check />}
            Save
          </Button>
        ) : savedUrl ? (
          <Button asChild variant="outline" className="h-10">
            <a href={savedUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink />
              Open
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}
