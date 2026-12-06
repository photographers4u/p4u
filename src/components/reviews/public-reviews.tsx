import { BadgeCheck, MessageSquareQuote } from "lucide-react";
import { Stars } from "@/components/reviews/stars";
import type { PublicReviews as PublicReviewsData } from "@/server/services/reviews";

const dateFormatter = new Intl.DateTimeFormat("en-IN", {
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

/** The Reviews tab on a public profile: summary, breakdown, list. */
export function PublicReviews({
  data,
  photographerName,
}: {
  data: PublicReviewsData;
  photographerName: string;
}) {
  if (data.count === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-16 text-center text-sm text-slate-500">
        No reviews yet. Reviews come only from clients who booked{" "}
        {photographerName} through P4U Studio.
      </div>
    );
  }
  const max = Math.max(...data.breakdown.map((row) => row.count), 1);

  return (
    <div className="grid gap-10 lg:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start">
        <div>
          <p className="text-5xl font-semibold tracking-tight text-slate-950">
            {data.average?.toFixed(1)}
          </p>
          <Stars value={data.average ?? 0} size="size-5" className="mt-2" />
          <p className="mt-1 text-sm text-slate-500">
            {data.count} verified review{data.count === 1 ? "" : "s"}
          </p>
        </div>
        <dl className="space-y-1.5">
          {data.breakdown.map((row) => (
            <div key={row.stars} className="flex items-center gap-2 text-sm">
              <dt className="w-6 text-slate-600">{row.stars}★</dt>
              <dd className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                <span
                  className="block h-full rounded-full bg-amber-400"
                  style={{ width: `${(row.count / max) * 100}%` }}
                />
              </dd>
              <span className="w-6 text-right text-xs tabular-nums text-slate-500">
                {row.count}
              </span>
            </div>
          ))}
        </dl>
        <p className="flex items-start gap-1.5 text-xs text-slate-500">
          <BadgeCheck className="mt-px size-3.5 shrink-0 text-emerald-600" />
          Every review is from a real booking managed in P4U Studio.
        </p>
      </aside>

      <ul className="space-y-6">
        {data.reviews.map((review) => (
          <li
            key={review.id}
            className="space-y-2 border-b border-slate-100 pb-6 last:border-0"
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <Stars value={review.rating} />
              <span className="font-medium text-slate-900">{review.name}</span>
              {review.shoot && (
                <span className="text-xs text-slate-500">· {review.shoot}</span>
              )}
              <span className="text-xs text-slate-400">
                · {dateFormatter.format(new Date(review.submittedAt))}
              </span>
            </div>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {review.text}
            </p>
            {review.reply && (
              <div className="ml-4 rounded-lg bg-slate-50 p-3 text-sm">
                <p className="flex items-center gap-1 text-xs font-medium text-slate-500">
                  <MessageSquareQuote className="size-3.5" />
                  Reply from {photographerName}
                </p>
                <p className="mt-1 whitespace-pre-line text-slate-700">
                  {review.reply}
                </p>
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
