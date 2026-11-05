"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import { requestCategoryLabels } from "@/lib/studio";
import { cn } from "@/lib/utils";
import {
  type RequestCategory,
  requestCategoryValues,
} from "@/zod/schema/studio";

export function PortalRequestForm({ token }: { token: string }) {
  const router = useRouter();
  const [category, setCategory] = useState<RequestCategory>("photos");
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        try {
          const response = await apiClient["studio-public"].portal[
            ":token"
          ].requests.$post({
            param: { token },
            json: { category, message: message.trim() },
          });
          const { errorMessage } = await readApiResponse(response);
          if (!response.ok) {
            toast.error(errorMessage ?? "Couldn't send your request.");
            return;
          }
          toast.success("Sent! Your studio will get back to you.");
          setMessage("");
          router.refresh();
        } catch {
          toast.error("Network error. Please try again.");
        } finally {
          setPending(false);
        }
      }}
    >
      <div className="flex flex-wrap gap-2">
        {requestCategoryValues.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setCategory(value)}
            className={cn(
              "rounded-full border px-3 py-1 text-sm transition-colors",
              category === value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-slate-200 hover:border-slate-300",
            )}
          >
            {requestCategoryLabels[value]}
          </button>
        ))}
      </div>
      <Textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        rows={4}
        maxLength={1000}
        required
        placeholder="e.g. Could we get a few more candid shots of my grandparents in the album?"
      />
      <Button
        type="submit"
        className="h-10 w-full"
        disabled={pending || !message.trim()}
      >
        {pending ? "Sending…" : "Send request"}
      </Button>
    </form>
  );
}
