"use client";

import { Check, Copy, ExternalLink, MessageCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { whatsappLink } from "@/lib/studio";

/** Copy / open / WhatsApp buttons for a client-facing path like `/q/abc`. */
export function ShareLink({
  path,
  phone,
  message,
}: {
  path: string;
  phone?: string | null;
  message: string;
}) {
  const [origin, setOrigin] = useState("");
  const [copied, setCopied] = useState(false);
  const url = `${origin}${path}`;

  useEffect(() => setOrigin(window.location.origin), []);

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
          {url || path}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Open link"
          asChild
        >
          <a href={path} target="_blank" rel="noreferrer">
            <ExternalLink />
          </a>
        </Button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy link"}
        </Button>
        <Button
          asChild
          size="sm"
          className="bg-emerald-600 text-white hover:bg-emerald-700"
        >
          <a
            href={
              phone
                ? whatsappLink(phone, `${message} ${url}`)
                : `https://wa.me/?text=${encodeURIComponent(`${message} ${url}`)}`
            }
            target="_blank"
            rel="noreferrer"
          >
            <MessageCircle />
            WhatsApp
          </a>
        </Button>
      </div>
    </div>
  );
}
