import { CirclePause, MapPin } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LandingContactLinks } from "@/components/studio/landing-contact-links";
import { LandingVisitBeacon } from "@/components/studio/landing-visit-beacon";
import { PublicEnquiryForm } from "@/components/studio/public-enquiry-form";
import type { SearchParamsRecord } from "@/lib/search-params";
import { resolveLandingContacts } from "@/lib/studio";
import { getPublicLandingPage } from "@/server/services/studio-leads";
import { LANDING_SLUG_PATTERN } from "@/zod/schema/studio";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<SearchParamsRecord>;
};

/** `?src=` / `?c=` (or utm_source / utm_campaign), cleaned to a safe tag. */
function readTag(value: string | string[] | undefined, max: number) {
  const raw = Array.isArray(value) ? value[0] : value;
  const tag = raw
    ?.toLowerCase()
    .replace(/[^a-z0-9_.-]/g, "")
    .slice(0, max);
  return tag || null;
}

async function load(slug: string) {
  return LANDING_SLUG_PATTERN.test(slug) ? getPublicLandingPage(slug) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = await load((await params).slug);
  if (!data) return { title: "Enquiry", robots: { index: false } };

  return {
    title: `${data.studio.name} · Enquire`,
    description: data.page.subtext ?? data.page.headline,
    robots: { index: false, follow: false },
    openGraph: {
      title: data.page.headline,
      description: data.page.subtext ?? undefined,
      images: data.page.coverUrl ? [data.page.coverUrl] : undefined,
    },
  };
}

export default async function LandingPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const data = await load(slug);

  if (!data) notFound();

  const { studio, page } = data;
  const src = readTag(query.src ?? query.utm_source, 40);
  const campaign = readTag(query.c ?? query.utm_campaign, 60);
  const contacts = resolveLandingContacts(page, studio.phone);

  return (
    <main data-studio className="min-h-svh bg-white">
      <LandingVisitBeacon slug={slug} src={src} campaign={campaign} />
      <div className="mx-auto max-w-lg">
        <div className="relative aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-primary/15 via-primary/5 to-white sm:mt-6 sm:rounded-2xl">
          {page.coverUrl ? (
            // biome-ignore lint/performance/noImgElement: user-supplied remote cover
            <img
              src={page.coverUrl}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center text-4xl font-semibold text-primary/40">
              {studio.name.slice(0, 1).toUpperCase()}
            </div>
          )}
        </div>
        <div className="space-y-6 px-5 pt-6 pb-12">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-primary">
              {studio.name}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">
              {page.headline}
            </h1>
            {page.subtext && (
              <p className="mt-2 text-sm text-muted-foreground">
                {page.subtext}
              </p>
            )}
            {studio.city && (
              <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
                <MapPin className="size-3" />
                {studio.city}
              </p>
            )}
          </div>
          {studio.acceptingEnquiries ? (
            <>
              <PublicEnquiryForm
                target={{ kind: "landing", slug, src, campaign }}
                fields={page.fields}
                buttonLabel={page.buttonLabel}
                thankYou={page.thankYou}
              />
              <LandingContactLinks
                contacts={contacts}
                studioName={studio.name}
              />
            </>
          ) : (
            <div className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-5">
              <CirclePause
                className="mt-0.5 size-5 shrink-0 text-slate-500"
                aria-hidden
              />
              <div>
                <p className="font-medium text-slate-900">
                  Not taking enquiries right now
                </p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {studio.name} has paused new enquiries. Please check back
                  later.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
