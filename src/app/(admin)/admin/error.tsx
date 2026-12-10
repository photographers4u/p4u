"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import Link from "next/link";
import posthog from "posthog-js";
import { useEffect } from "react";
import { Button } from "@/components/ui/button";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    posthog.captureException(error);
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
      <span className="flex size-12 items-center justify-center rounded-full bg-rose-50 text-rose-600">
        <TriangleAlert className="size-6" />
      </span>
      <h1 className="text-lg font-semibold text-slate-950">
        This page didn&apos;t load
      </h1>
      <p className="max-w-md text-sm text-slate-500">
        Something went wrong while loading it. Try again; if it keeps happening,
        share the reference below with whoever maintains the site.
      </p>
      {error.digest ? (
        <code className="rounded bg-slate-100 px-2 py-1 text-xs text-slate-600">
          Ref: {error.digest}
        </code>
      ) : null}
      <div className="mt-2 flex gap-2">
        <Button type="button" onClick={() => reset()} className="gap-2">
          <RotateCcw className="size-4" />
          Try again
        </Button>
        <Button asChild variant="outline">
          <Link href="/admin">Admin dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
