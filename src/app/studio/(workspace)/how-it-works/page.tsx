import { ArrowRight, CheckCircle2, PlayCircle } from "lucide-react";
import type { Metadata, Route } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { StudioCard, StudioPageHeader } from "@/components/studio/studio-ui";
import { Button } from "@/components/ui/button";
import { getYouTubeId, HOW_IT_WORKS_TOPICS } from "@/config/how-it-works";
import type { SearchParamsRecord } from "@/lib/search-params";
import { cn } from "@/lib/utils";
import { getStudioPageContext } from "@/server/services/studio";

export const metadata: Metadata = { title: "How it works" };

function topicHref(slug: string) {
  return `/studio/how-it-works?topic=${slug}` as Route;
}

export default async function HowItWorksPage({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  await getStudioPageContext(await headers(), "schedule.view");
  const params = await searchParams;
  const index = Math.max(
    0,
    HOW_IT_WORKS_TOPICS.findIndex((t) => t.slug === params.topic),
  );
  const topic = HOW_IT_WORKS_TOPICS[index];
  const next = HOW_IT_WORKS_TOPICS[index + 1];
  const videoId = getYouTubeId(topic.videoUrl);
  const ready = HOW_IT_WORKS_TOPICS.filter((t) =>
    getYouTubeId(t.videoUrl),
  ).length;

  return (
    <>
      <StudioPageHeader
        title="How it works"
        subtitle="Short videos that walk you through every part of P4U Studio."
      />

      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <nav aria-label="Topics" className="lg:sticky lg:top-6 lg:self-start">
          <p className="mb-2 px-2 text-xs text-muted-foreground">
            {ready} of {HOW_IT_WORKS_TOPICS.length} videos available
          </p>
          <ol className="flex gap-1 overflow-x-auto pb-1 scrollbar-none lg:flex-col lg:overflow-visible">
            {HOW_IT_WORKS_TOPICS.map((item, i) => {
              const active = item.slug === topic.slug;
              const hasVideo = Boolean(getYouTubeId(item.videoUrl));
              return (
                <li key={item.slug} className="shrink-0">
                  <Link
                    href={topicHref(item.slug)}
                    scroll={false}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm transition-colors",
                      active
                        ? "bg-primary/10 font-medium text-primary"
                        : "text-slate-700 hover:bg-slate-100",
                    )}
                  >
                    <span
                      className={cn(
                        "flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                        active
                          ? "bg-primary text-primary-foreground"
                          : "bg-slate-100 text-slate-500",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="whitespace-nowrap lg:whitespace-normal">
                      {item.title}
                    </span>
                    {hasVideo && (
                      <PlayCircle
                        aria-label="Video available"
                        className="ml-auto size-3.5 shrink-0 text-slate-400"
                      />
                    )}
                  </Link>
                </li>
              );
            })}
          </ol>
        </nav>

        <StudioCard className="overflow-hidden">
          <div className="relative aspect-video w-full bg-slate-950">
            {videoId ? (
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${videoId}?rel=0&modestbranding=1`}
                title={`How it works: ${topic.title}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                loading="lazy"
                referrerPolicy="strict-origin-when-cross-origin"
                className="absolute inset-0 size-full border-0"
              />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-linear-to-br from-slate-900 to-slate-800 text-center text-white">
                <span className="flex size-14 items-center justify-center rounded-full bg-white/10">
                  <PlayCircle className="size-7" />
                </span>
                <p className="text-base font-semibold">Video coming soon</p>
                <p className="max-w-xs text-sm text-white/60">
                  We&apos;re recording a walkthrough of {topic.title}.
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-start justify-between gap-4 p-5 sm:p-6">
            <div className="min-w-0">
              <p className="text-xs font-medium text-primary">
                Step {index + 1} of {HOW_IT_WORKS_TOPICS.length}
              </p>
              <h2 className="mt-1 text-lg font-semibold text-slate-950">
                {topic.title}
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {topic.description}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <Link href={topic.href as Route}>
                  Open {topic.title.split(" ")[0]}
                </Link>
              </Button>
              {next ? (
                <Button asChild>
                  <Link href={topicHref(next.slug)} scroll={false}>
                    Next: {next.title}
                    <ArrowRight />
                  </Link>
                </Button>
              ) : (
                <span className="flex items-center gap-1.5 text-sm font-medium text-emerald-600">
                  <CheckCircle2 className="size-4" />
                  That&apos;s everything
                </span>
              )}
            </div>
          </div>
        </StudioCard>
      </div>
    </>
  );
}
