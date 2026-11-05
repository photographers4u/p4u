"use client";

import { Eye, EyeOff, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";

/** Password screen in front of a protected deliverables page. */
export function DeliveryUnlockForm({
  slug,
  studioName,
  hint,
}: {
  slug: string;
  studioName: string;
  hint: string | null;
}) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);

    try {
      const response = await apiClient["studio-public"].d[":slug"].unlock.$post(
        { param: { slug }, json: { password } },
      );
      const { errorMessage } = await readApiResponse(response);

      if (!response.ok) {
        setError(errorMessage ?? "That password isn't right.");
        return;
      }
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-white px-4 py-12">
      <form
        onSubmit={submit}
        className="w-full max-w-sm rounded-[2rem] border border-slate-200 p-8 text-center shadow-sm"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.25em] text-primary">
          {studioName}
        </p>
        <h1 className="mt-3 text-2xl font-semibold tracking-tight">
          Your deliverables are protected
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Enter the password your photographer shared with you.
        </p>

        <div className="relative mt-6">
          <Input
            type={visible ? "text" : "password"}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Password"
            autoComplete="off"
            autoFocus
            aria-invalid={error ? true : undefined}
            className="h-11 pr-11"
          />
          <button
            type="button"
            onClick={() => setVisible((value) => !value)}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground"
            aria-label={visible ? "Hide password" : "Show password"}
          >
            {visible ? (
              <EyeOff className="size-4" />
            ) : (
              <Eye className="size-4" />
            )}
          </button>
        </div>

        {error ? (
          <p className="mt-2 text-sm text-destructive">{error}</p>
        ) : hint ? (
          <p className="mt-2 text-sm text-muted-foreground">Hint: {hint}</p>
        ) : null}

        <Button
          type="submit"
          className="mt-5 h-11 w-full"
          disabled={pending || !password}
        >
          {pending && <Loader2 className="animate-spin" />}
          View deliverables
        </Button>
      </form>
      <p className="mt-6 text-[11px] uppercase tracking-[0.25em] text-muted-foreground">
        Shared securely via P4U Studio
      </p>
    </main>
  );
}
