"use client";

import { Lock } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function SheetUnlockForm({
  slug,
  studioName,
  title,
}: {
  slug: string;
  studioName: string;
  title: string;
}) {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/studio-public/sheets/${slug}/unlock`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      if (response.ok) {
        router.refresh();
        return;
      }
      const body = (await response.json().catch(() => null)) as {
        message?: string;
      } | null;
      setError(body?.message ?? "That PIN isn't right.");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-svh items-center justify-center bg-slate-50 px-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm"
      >
        <span className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-slate-100">
          <Lock className="size-5 text-slate-600" />
        </span>
        <div>
          <p className="text-xs font-medium tracking-widest text-slate-500 uppercase">
            {studioName}
          </p>
          <h1 className="mt-1 text-xl font-semibold text-slate-950">{title}</h1>
          <p className="mt-1 text-sm text-slate-600">
            Enter the 4-digit PIN your photographer sent you.
          </p>
        </div>
        <Input
          aria-label="PIN"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{4}"
          maxLength={4}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
          className="text-center text-2xl tracking-[0.5em]"
          autoFocus
        />
        {error ? (
          <p className="text-sm text-red-600" role="alert">
            {error}
          </p>
        ) : null}
        <Button
          type="submit"
          className="w-full"
          disabled={busy || pin.length !== 4}
        >
          {busy ? "Checking…" : "Open my photos"}
        </Button>
      </form>
    </main>
  );
}
