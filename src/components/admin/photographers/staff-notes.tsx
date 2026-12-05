"use client";

import { LoaderCircle, Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { getProfileInitials } from "@/lib/photographer-presentation";

const MAX_LENGTH = 2000;

const timestampFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

export type StaffNoteView = {
  id: string;
  authorName: string;
  body: string;
  createdAt: Date;
};

/**
 * Internal case notes on a photographer: call outcomes, follow-ups, context
 * for the next reviewer. Staff only; the photographer never sees them.
 */
export function StaffNotes({
  photographerId,
  notes,
  canWrite,
  compact = false,
}: {
  photographerId: string;
  notes: StaffNoteView[];
  canWrite: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function save() {
    const text = body.trim();
    if (!text) return;
    setIsSaving(true);
    try {
      const response = await apiClient.admin.photographers[":id"].notes.$post({
        param: { id: photographerId },
        json: { body: text },
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "We couldn't save that note.");
        return;
      }
      setBody("");
      router.refresh();
    } catch {
      toast.error("We couldn't reach the server. Try again.");
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {canWrite ? (
        <div className="space-y-2">
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            onKeyDown={(event) => {
              if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
                event.preventDefault();
                void save();
              }
            }}
            maxLength={MAX_LENGTH}
            rows={compact ? 2 : 3}
            placeholder="Add a note for the team: call outcome, what you asked for, next step…"
            disabled={isSaving}
            className="w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm outline-none transition focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
              <Lock className="size-3" />
              Only staff can see notes
            </span>
            <Button
              size="sm"
              disabled={isSaving || body.trim().length === 0}
              onClick={() => void save()}
              className="gap-2"
            >
              {isSaving ? (
                <LoaderCircle className="size-3.5 animate-spin" />
              ) : null}
              Add note
            </Button>
          </div>
        </div>
      ) : null}

      {notes.length === 0 ? (
        <p className="text-sm text-slate-500">No notes yet.</p>
      ) : (
        <ul className="space-y-3">
          {notes.map((note) => (
            <li key={note.id} className="flex gap-3">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-[10px] font-semibold text-white">
                {getProfileInitials(note.authorName)}
              </span>
              <div className="min-w-0 flex-1 rounded-lg bg-slate-50 px-3 py-2">
                <p className="text-xs text-slate-500">
                  <span className="font-medium text-slate-900">
                    {note.authorName}
                  </span>{" "}
                  · {timestampFormatter.format(new Date(note.createdAt))}
                </p>
                <p className="mt-0.5 text-sm whitespace-pre-line text-slate-700">
                  {note.body}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
