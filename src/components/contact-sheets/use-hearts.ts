"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

type SaveState = "saved" | "saving" | "offline";

/**
 * Hearts with autosave. Each tap is shown at once and sent to the server;
 * taps that couldn't be sent (offline, flaky network) wait in localStorage
 * and are retried, so neither a reload nor a dropped connection loses them.
 */
export function useHearts(
  slug: string,
  initial: Record<string, boolean>,
  { readOnly }: { readOnly: boolean },
) {
  const storageKey = `p4u_sheet_pending_${slug}`;
  const [loved, setLoved] = useState<Record<string, boolean>>(initial);
  const [state, setState] = useState<SaveState>("saved");
  const pending = useRef<Record<string, boolean>>({});
  const inFlight = useRef(false);

  const persist = useCallback(() => {
    try {
      if (Object.keys(pending.current).length) {
        localStorage.setItem(storageKey, JSON.stringify(pending.current));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // Private mode: the in-memory queue still retries.
    }
  }, [storageKey]);

  const flush = useCallback(async () => {
    if (inFlight.current || readOnly) return;
    const entries = Object.entries(pending.current);
    if (!entries.length) {
      setState("saved");
      return;
    }
    inFlight.current = true;
    setState("saving");
    let offline = false;
    for (const [photoId, value] of entries) {
      try {
        const response = await fetch(
          `/api/studio-public/sheets/${slug}/photos/${photoId}/love`,
          {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ loved: value }),
          },
        );
        if (pending.current[photoId] === value) delete pending.current[photoId];
        if (!response.ok) {
          // A refusal (limit reached, already submitted): undo the tap.
          const body = (await response.json().catch(() => null)) as {
            message?: string;
          } | null;
          setLoved((current) => ({ ...current, [photoId]: !value }));
          toast.error(body?.message ?? "Couldn't save that heart.");
        }
      } catch {
        offline = true;
        break;
      }
    }
    persist();
    inFlight.current = false;
    if (offline) setState("offline");
    else if (Object.keys(pending.current).length) void flush();
    else setState("saved");
  }, [persist, readOnly, slug]);

  // Taps saved on this device but not yet on the server win over the
  // server's copy (they're newer).
  useEffect(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem(storageKey) ?? "{}",
      ) as Record<string, boolean>;
      if (Object.keys(saved).length && !readOnly) {
        pending.current = saved;
        setLoved((current) => ({ ...current, ...saved }));
        void flush();
      } else if (readOnly) {
        localStorage.removeItem(storageKey);
      }
    } catch {
      // ignore
    }
  }, [flush, readOnly, storageKey]);

  useEffect(() => {
    const retry = () => void flush();
    window.addEventListener("online", retry);
    const timer = setInterval(() => {
      if (Object.keys(pending.current).length) void flush();
    }, 10_000);
    return () => {
      window.removeEventListener("online", retry);
      clearInterval(timer);
    };
  }, [flush]);

  const toggle = useCallback(
    (photoId: string, limit: number | null) => {
      if (readOnly) return;
      setLoved((current) => {
        const next = !current[photoId];
        if (next && limit) {
          const count = Object.values(current).filter(Boolean).length;
          if (count >= limit) {
            toast.error(
              `You can pick up to ${limit} photos. Remove one to add another.`,
            );
            return current;
          }
        }
        pending.current[photoId] = next;
        persist();
        queueMicrotask(() => void flush());
        if (next && typeof navigator !== "undefined") navigator.vibrate?.(10);
        return { ...current, [photoId]: next };
      });
    },
    [flush, persist, readOnly],
  );

  const count = Object.values(loved).filter(Boolean).length;
  const hasPending = () => Object.keys(pending.current).length > 0;
  return { loved, toggle, count, state, flush, hasPending };
}
