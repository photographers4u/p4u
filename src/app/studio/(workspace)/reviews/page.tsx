import { Clock, Star, ThumbsUp } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { Stars } from "@/components/reviews/stars";
import { ReviewReply } from "@/components/studio/review-actions";
import { ShareLink } from "@/components/studio/share-link";
import {
  EmptyState,
  StatCard,
  StudioCard,
  StudioCardHeader,
  StudioPageHeader,
} from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import { formatDay, shootTypeLabels } from "@/lib/studio";
import { collections } from "@/server/db";
import { listStudioReviews } from "@/server/services/reviews";
import { getStudioPageContext } from "@/server/services/studio";

export const metadata: Metadata = { title: "Reviews" };

export default async function StudioReviewsPage() {
  const { studio } = await getStudioPageContext(await headers());
  const [reviews, photographer] = await Promise.all([
    listStudioReviews(studio.id),
    collections.photographer.findOne(
      { userId: studio.ownerId },
      { projection: { slug: 1, isPublished: 1, ratingAvg: 1, ratingCount: 1 } },
    ),
  ]);
  const published = reviews.filter((r) => r.status === "published");
  const hidden = reviews.filter((r) => r.status === "hidden");
  const waiting = reviews.filter((r) => r.status === "requested");
  const average = photographer?.ratingAvg ?? null;

  return (
    <>
      <StudioPageHeader
        title="Reviews"
        subtitle="Verified reviews from your clients, shown on your public profile."
        actions={
          photographer?.isPublished ? (
            <Button asChild variant="outline" size="sm">
              <Link href={`/p/${photographer.slug}`}>View profile</Link>
            </Button>
          ) : null
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          icon={Star}
          tone="warning"
          label="Average rating"
          value={average ? `${average.toFixed(1)} ★` : "—"}
        />
        <StatCard
          icon={ThumbsUp}
          tone="success"
          label="Published"
          value={String(published.length)}
        />
        <StatCard
          icon={Clock}
          label="Waiting on clients"
          value={String(waiting.length)}
        />
      </div>

      {!photographer?.isPublished && (
        <StudioCard className="border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Reviews show on your Photographers4U profile. Publish your profile so
          clients can leave one.
        </StudioCard>
      )}

      <StudioCard>
        <StudioCardHeader
          title="From your clients"
          subtitle="Mark a project completed and we'll email the client a review link 3 days later. Or tap “Ask for a review” on any project."
        />
        {published.length + hidden.length === 0 ? (
          <EmptyState
            icon={Star}
            title="No reviews yet"
            description="Open a project and tap “Ask for a review”, then share the link on WhatsApp."
            action={
              <Button asChild size="sm">
                <Link href="/studio/projects">Go to projects</Link>
              </Button>
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100">
            {[...published, ...hidden].map((review) => (
              <li key={review.id} className="space-y-2 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Stars value={review.rating ?? 0} />
                    <span className="font-medium">
                      {review.displayName || review.clientName}
                    </span>
                    {review.shootType && (
                      <span className="text-xs text-muted-foreground">
                        ·{" "}
                        {(shootTypeLabels as Record<string, string>)[
                          review.shootType
                        ] ?? review.shootType}
                      </span>
                    )}
                    {review.status === "hidden" && (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600">
                        Hidden by P4U
                        {review.hiddenReason ? `: ${review.hiddenReason}` : ""}
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {formatDay(review.submittedAt ?? review.createdAt)}
                  </span>
                </div>
                <p className="whitespace-pre-line text-sm text-slate-700">
                  {review.text}
                </p>
                <ReviewReply id={review.id} reply={review.reply} />
              </li>
            ))}
          </ul>
        )}
      </StudioCard>

      {waiting.length > 0 && (
        <StudioCard>
          <StudioCardHeader
            title="Waiting on clients"
            subtitle="Links you've sent that haven't been used yet."
          />
          <ul className="divide-y divide-slate-100">
            {waiting.map((review) => (
              <li
                key={review.id}
                className="grid gap-3 p-5 sm:grid-cols-[minmax(0,1fr)_320px] sm:items-center"
              >
                <div>
                  <Link
                    href={`/studio/projects/${review.projectId}`}
                    className="font-medium hover:underline"
                  >
                    {review.clientName}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    Asked {formatDay(review.requestedAt)}
                    {review.emailedAt ? " · emailed" : ""}
                  </p>
                </div>
                <ShareLink
                  path={`/review/${review.token}`}
                  message={`Hi ${review.clientName}, thank you for choosing ${studio.name}! It would mean a lot if you could leave us a quick review:`}
                />
              </li>
            ))}
          </ul>
        </StudioCard>
      )}
    </>
  );
}
