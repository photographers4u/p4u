import { CheckCircle2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReviewForm } from "@/components/reviews/review-form";
import { Stars } from "@/components/reviews/stars";
import { Button } from "@/components/ui/button";
import { getReviewForClient } from "@/server/services/reviews";

export const metadata: Metadata = {
  title: "Write a review",
  robots: { index: false, follow: false },
};

export default async function ReviewPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const review = /^[a-z0-9]{24}$/.test(token)
    ? await getReviewForClient(token)
    : null;
  if (!review) notFound();

  return (
    <main className="min-h-svh bg-slate-50 px-4 py-10 sm:py-16">
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8">
        {review.status === "requested" ? (
          <>
            <header className="mb-6 text-center">
              <p className="text-xs font-medium uppercase tracking-wider text-primary">
                Photographers4U review
              </p>
              <h1 className="mt-2 text-2xl font-semibold tracking-tight">
                How was {review.studioName}?
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                Hi {review.clientName}, your honest review helps other families
                choose their photographer.
              </p>
            </header>
            <ReviewForm token={token} clientName={review.clientName} />
          </>
        ) : (
          <div className="space-y-4 py-4 text-center">
            <CheckCircle2 className="mx-auto size-12 text-emerald-500" />
            <h1 className="text-2xl font-semibold tracking-tight">
              Thank you for your review!
            </h1>
            {review.rating ? (
              <Stars
                value={review.rating}
                size="size-6"
                className="justify-center"
              />
            ) : null}
            {review.text && (
              <p className="whitespace-pre-line text-sm text-slate-600">
                “{review.text}”
              </p>
            )}
            {review.profileSlug && (
              <Button asChild variant="outline">
                <Link href={`/p/${review.profileSlug}`}>
                  See {review.studioName}'s profile
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>
    </main>
  );
}
