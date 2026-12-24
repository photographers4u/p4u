import { Star } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ReviewModeration } from "@/components/admin/review-moderation";
import { EmptyState } from "@/components/admin/ui/empty-state";
import { PageHeader } from "@/components/admin/ui/page-header";
import { Stars } from "@/components/reviews/stars";
import type { SearchParamsRecord } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getAdminAuthSession } from "@/server/auth/session";
import { listReviewsForAdmin } from "@/server/services/reviews";

export const metadata: Metadata = { title: "Reviews" };

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

const FILTERS = [
  { value: "all", label: "All" },
  { value: "low", label: "1–2 stars" },
  { value: "hidden", label: "Hidden" },
] as const;

export default async function AdminReviewsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  await getAdminAuthSession({
    headers: await headers(),
    permission: "reviews.moderate",
  });
  const params = await searchParams;
  const filter = FILTERS.find((f) => f.value === params.filter)?.value ?? "all";
  const rows = await listReviewsForAdmin({
    status: filter === "hidden" ? "hidden" : undefined,
    limit: 300,
  });
  const reviews =
    filter === "low" ? rows.filter((r) => (r.rating ?? 0) <= 2) : rows;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reviews"
        description="Client reviews go live as soon as they're posted. Hide anything abusive, fake or off-topic."
      />

      <nav className="flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.value}
            href={
              f.value === "all"
                ? "/admin/reviews"
                : `/admin/reviews?filter=${f.value}`
            }
            className={cn(
              "rounded-full border px-3 py-1 text-sm",
              f.value === filter
                ? "border-primary bg-primary/10 font-medium text-primary"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {reviews.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No reviews here"
          description="Reviews appear when clients answer a photographer's review link."
        />
      ) : (
        <ul className="divide-y rounded-xl border bg-card">
          {reviews.map((review) => (
            <li
              key={review.id}
              className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between"
            >
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Stars value={review.rating ?? 0} />
                  <span className="font-medium">
                    {review.displayName || review.clientName}
                  </span>
                  <span className="text-muted-foreground">for</span>
                  {review.photographerSlug ? (
                    <Link
                      href={`/admin/photographer/${review.photographerId}`}
                      className="font-medium text-primary hover:underline"
                    >
                      {review.photographerName}
                    </Link>
                  ) : (
                    <span>{review.photographerName}</span>
                  )}
                  <span className="text-xs text-muted-foreground">
                    ·{" "}
                    {dateFormatter.format(
                      new Date(review.submittedAt ?? review.createdAt),
                    )}
                  </span>
                  {review.status === "hidden" && (
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs">
                      Hidden
                      {review.hiddenReason ? `: ${review.hiddenReason}` : ""}
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-line text-sm text-foreground/80">
                  {review.text}
                </p>
                {review.reply && (
                  <p className="border-l-2 pl-3 text-xs text-muted-foreground">
                    Reply: {review.reply}
                  </p>
                )}
              </div>
              <ReviewModeration id={review.id} status={review.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
