"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { useNotifications } from "@/lib/notifications-context";
import { StudioCard } from "./studio-ui";

type Prefs = { email: boolean };

/** Settings -> Workspace: where new-lead and client-activity alerts go. */
export function NotificationSettings({ defaults }: { defaults: Prefs }) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(defaults);
  const [saving, setSaving] = useState(false);
  const { browserPermission, enableBrowserNotifications } = useNotifications();

  async function toggle(key: keyof Prefs, value: boolean) {
    const next = { ...prefs, [key]: value };
    setPrefs(next);
    setSaving(true);
    try {
      const response = await apiClient.studio["notify-settings"].$put({
        json: next,
      });
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        setPrefs(prefs);
        toast.error(errorMessage ?? "Couldn't save.");
        return;
      }
      toast.success("Notification settings saved");
      router.refresh();
    } catch {
      setPrefs(prefs);
      toast.error("Network error. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const options: { key: keyof Prefs; label: string; hint: string }[] = [
    {
      key: "email",
      label: "Email",
      hint: "New enquiries and client activity, with the full details.",
    },
  ];

  return (
    <StudioCard className="max-w-2xl p-6">
      <h2 className="font-semibold text-slate-950">Notifications</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        You always see alerts in Studio. Choose whether they're also emailed to
        you.
      </p>
      <div className="mt-4 space-y-3">
        {options.map((option) => (
          <label key={option.key} className="flex items-start gap-3 text-sm">
            <input
              type="checkbox"
              checked={prefs[option.key]}
              disabled={saving}
              onChange={(event) =>
                void toggle(option.key, event.target.checked)
              }
              className="mt-0.5 size-4 accent-[var(--primary)]"
            />
            <span>
              <span className="font-medium text-slate-900">{option.label}</span>
              <span className="block text-xs text-muted-foreground">
                {option.hint}
              </span>
            </span>
          </label>
        ))}
        <div className="flex items-start gap-3 text-sm">
          <span className="mt-0.5 size-4" aria-hidden />
          <span className="flex-1">
            <span className="font-medium text-slate-900">Desktop alerts</span>
            <span className="block text-xs text-muted-foreground">
              {browserPermission === "granted"
                ? "On for this browser. New alerts pop up even when Studio is in a background tab."
                : browserPermission === "denied"
                  ? "Blocked in this browser. Allow notifications for this site in your browser settings."
                  : browserPermission === "unsupported"
                    ? "This browser doesn't support desktop alerts."
                    : "A pop-up for new enquiries while Studio is open in a background tab."}
            </span>
          </span>
          {browserPermission === "default" ? (
            <button
              type="button"
              onClick={() => void enableBrowserNotifications()}
              className="rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium hover:bg-slate-50"
            >
              Turn on
            </button>
          ) : null}
        </div>
      </div>
    </StudioCard>
  );
}
