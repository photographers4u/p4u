"use client";

import { Loader2, Star } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { cn } from "@/lib/utils";

const HINTS = [
  "",
  "Poor",
  "Below expectations",
  "Good",
  "Great",
  "Outstanding",
];

/** The client's one-time review form at /review/[token]. */
export function ReviewForm({
  token,
  clientName,
}: {
  token: string;
  clientName: string;
}) {
  const router = useRouter();
  const ids = { text: useId(), name: useId() };
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [text, setText] = useState("");
  const [displayName, setDisplayName] = useState(clientName);
  const [pending, setPending] = useState(false);
  const shown = hover || rating;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!rating) {
      toast.error("Tap a star to rate.");
      return;
    }
    if (text.trim().length < 10) {
      toast.error("Write at least a sentence about your experience.");
      return;
    }
    setPending(true);
    try {
      const response = await apiClient["studio-public"].reviews[":token"].$post(
        {
          param: { token },
          json: {
            rating,
            text: text.trim(),
            displayName: displayName.trim() || null,
          },
        },
      );
      const { errorMessage } = await readApiResponse(response);
      if (!response.ok) {
        toast.error(errorMessage ?? "Couldn't send your review.");
        return;
      }
      router.refresh();
    } catch {
      toast.error("Network error. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <fieldset className="space-y-2 text-center">
        <legend className="sr-only">Your rating</legend>
        <div className="flex justify-center gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              aria-label={`${n} star${n === 1 ? "" : "s"}`}
              aria-pressed={rating === n}
              onMouseEnter={() => setHover(n)}
              onMouseLeave={() => setHover(0)}
              onClick={() => setRating(n)}
              className="rounded-md p-1 transition-transform hover:scale-110 focus-visible:outline-2 focus-visible:outline-primary"
            >
              <Star
                className={cn(
                  "size-10",
                  n <= shown
                    ? "fill-amber-400 text-amber-400"
                    : "text-slate-300",
                )}
              />
            </button>
          ))}
        </div>
        <p className="h-5 text-sm font-medium text-slate-600">{HINTS[shown]}</p>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor={ids.text} className="text-sm font-medium">
          Tell others about your experience
        </label>
        <Textarea
          id={ids.text}
          value={text}
          onChange={(e) => setText(e.target.value.slice(0, 1500))}
          rows={5}
          placeholder="How were they on the day? How did the photos turn out? Would you recommend them?"
        />
        <p className="text-right text-xs text-muted-foreground">
          {text.length}/1500
        </p>
      </div>

      <div className="space-y-1.5">
        <label htmlFor={ids.name} className="text-sm font-medium">
          Show my name as
        </label>
        <Input
          id={ids.name}
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value.slice(0, 60))}
          placeholder="e.g. Priya & Arjun"
          className="h-10"
        />
      </div>

      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" />}
        Post review
      </Button>
      <p className="text-center text-xs text-muted-foreground">
        Your review appears on their public Photographers4U profile.
      </p>
    </form>
  );
}
