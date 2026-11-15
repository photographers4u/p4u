"use client";

import { Loader2, Lock, PenLine } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

/** 4-digit PIN screen in front of a protected client portal. */
export function PortalPinGate({
  token,
  studioName,
}: {
  token: string;
  studioName: string;
}) {
  const router = useRouter();
  const [digits, setDigits] = useState(["", "", "", ""]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  async function submit(pin: string) {
    setPending(true);
    setError(null);
    try {
      const response = await apiClient["studio-public"].portal[
        ":token"
      ].unlock.$post({ param: { token }, json: { pin } });
      if (!response.ok) {
        const { errorMessage } = await readApiResponse(response);
        setError(errorMessage ?? "That PIN isn't right.");
        setDigits(["", "", "", ""]);
        inputs.current[0]?.focus();
        return;
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  function setDigit(index: number, value: string) {
    const clean = value.replace(/\D/g, "");
    if (clean.length > 1) {
      // Pasted the whole PIN.
      const next = clean.slice(0, 4).split("");
      while (next.length < 4) next.push("");
      setDigits(next);
      if (next.every(Boolean)) void submit(next.join(""));
      else inputs.current[next.findIndex((d) => !d)]?.focus();
      return;
    }
    const next = [...digits];
    next[index] = clean;
    setDigits(next);
    if (clean && index < 3) inputs.current[index + 1]?.focus();
    if (next.every(Boolean)) void submit(next.join(""));
  }

  return (
    <main
      data-studio
      className="flex min-h-svh items-center justify-center bg-slate-50 px-4"
    >
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Lock className="size-5" />
        </span>
        <p className="mt-4 text-xs font-medium uppercase tracking-wider text-primary">
          {studioName}
        </p>
        <h1 className="mt-1 text-xl font-semibold">Enter your portal PIN</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Your studio shared a 4-digit PIN with you.
        </p>
        <fieldset className="mt-5 flex justify-center gap-2" disabled={pending}>
          <legend className="sr-only">Portal PIN</legend>
          {digits.map((digit, index) => (
            <input
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed 4 slots
              key={index}
              ref={(el) => {
                inputs.current[index] = el;
              }}
              aria-label={`Digit ${index + 1}`}
              inputMode="numeric"
              autoComplete={index === 0 ? "one-time-code" : "off"}
              maxLength={index === 0 ? 4 : 1}
              value={digit}
              onChange={(e) => setDigit(index, e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Backspace" && !digit && index > 0) {
                  inputs.current[index - 1]?.focus();
                }
              }}
              className="size-12 rounded-lg border border-slate-300 text-center text-xl font-semibold outline-none focus:border-primary focus:ring-3 focus:ring-primary/20"
            />
          ))}
        </fieldset>
        {pending && (
          <Loader2 className="mx-auto mt-4 size-5 animate-spin text-muted-foreground" />
        )}
        {error && (
          <p className="mt-4 text-sm text-red-600" role="alert">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}

/** Type-your-name signature for the project contract. */
export function PortalContractSign({
  token,
  clientName,
}: {
  token: string;
  clientName: string;
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [agree, setAgree] = useState(false);
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!agree) {
          toast.error("Please tick the box to agree.");
          return;
        }
        setPending(true);
        try {
          const response = await apiClient["studio-public"].portal[
            ":token"
          ].sign.$post({
            param: { token },
            json: { name: name.trim(), agree: true },
          });
          if (!response.ok) {
            const { errorMessage } = await readApiResponse(response);
            toast.error(errorMessage ?? "Couldn't sign the contract.");
            return;
          }
          toast.success("Contract signed. Thank you!");
          router.refresh();
        } catch {
          toast.error("Network error. Please try again.");
        } finally {
          setPending(false);
        }
      }}
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        <PenLine className="size-4 text-primary" />
        Sign the contract
      </p>
      <Input
        aria-label="Your full name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={`Type your full name, e.g. ${clientName}`}
        maxLength={120}
        required
        className="h-10 bg-white"
      />
      <label className="flex items-start gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={agree}
          onChange={(e) => setAgree(e.target.checked)}
          className="mt-0.5 size-4 accent-[var(--primary)]"
        />
        I have read and agree to this contract. Typing my name counts as my
        signature.
      </label>
      <Button
        type="submit"
        className="w-full"
        disabled={pending || !name.trim()}
      >
        {pending && <Loader2 className="animate-spin" />}
        Sign contract
      </Button>
    </form>
  );
}
