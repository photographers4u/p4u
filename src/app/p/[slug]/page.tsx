import { CirclePause, MapPin, Pencil, Phone, Plus, Star } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ProfileViewBeacon } from "@/components/analytics/profile-view-beacon";
import { BookmarkButton } from "@/components/bookmark-button";
import { ContactActionButton } from "@/components/contact-action-button";
import { Footer } from "@/components/footer";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import Navbar from "@/components/navbar";
import { PhotographerVerificationBadge } from "@/components/photographer-verification-badge";
import { PhotographerWorkGallery } from "@/components/photographer-work-gallery";
import { ProfileHeroAvatar } from "@/components/profile-hero-avatar";
import { PublicReviews } from "@/components/reviews/public-reviews";
import { ShareProfileButton } from "@/components/share-profile-button";
import { AvailabilityChecker } from "@/components/studio/availability-checker";
import { ProfileEnquiryButton } from "@/components/studio/profile-enquiry-button";
import { PublicPackages } from "@/components/studio/public-packages";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { siteConfig } from "@/config/site";
import { buildAuthRedirectPath } from "@/lib/auth-redirect";
import { sanitizeBookmarkStore } from "@/lib/bookmark-store";
import { BookmarkProvider } from "@/lib/bookmarks-context";
import { poppins } from "@/lib/fonts";
import {
  formatPhotographerCountry,
  formatPhotographerExperience,
  getProfileInitials,
} from "@/lib/photographer-presentation";
import {
  buildPhotographerShareDescription,
  formatDisplayName,
} from "@/lib/photographer-share";
import { cn } from "@/lib/utils";
import { getYouTubeVideoEmbedUrl } from "@/lib/video-embeds";
import { isBotUserAgent } from "@/server/analytics/device";
import { getAuthSession } from "@/server/auth/session";
import { NotFoundError } from "@/server/db/helpers/errors";
import { hasProBadge } from "@/server/services/billing";
import { hasBookmarkByUserId } from "@/server/services/bookmark";
import {
  getCurrentPhotographer,
  getPreviewPhotographerBySlug,
  getPublicPhotographerBySlug,
} from "@/server/services/photographer";
import { recordProfileView } from "@/server/services/photographer-event";
import { getPublicReviews } from "@/server/services/reviews";
import { getPublicBusyDates } from "@/server/services/studio-availability";
import { getProfileEnquiryConfig } from "@/server/services/studio-leads";
import {
  getPublicCustomServices,
  getPublicPackages,
} from "@/server/services/studio-services";

/** Shown instead of Enquire / Call while the photographer has paused enquiries. */
function EnquiriesPausedNotice({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm font-medium text-slate-600",
        className,
      )}
    >
      <CirclePause className="size-4 shrink-0" aria-hidden />
      Not taking enquiries right now
    </p>
  );
}

type PhotographerMetadataParams = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: PhotographerMetadataParams): Promise<Metadata> {
  const { slug } = await params;

  try {
    const photographer = await getPublicPhotographerBySlug(slug);
    const name = formatDisplayName(photographer.name);
    const city = photographer.locationCity?.trim();
    const title = city ? `${name} - Photographer in ${city}` : name;
    const socialTitle = `${title} | ${siteConfig.name}`;
    const description = buildPhotographerShareDescription(photographer);
    // Points at the sibling opengraph-image route (branded card with
    // name, city, specialities, price and portfolio shots).
    const shareImage = {
      url: `/p/${slug}/opengraph-image`,
      width: 1200,
      height: 630,
      type: "image/jpeg",
      alt: `${name} on ${siteConfig.name}`,
    };

    return {
      title,
      description,
      alternates: { canonical: `/p/${slug}` },
      openGraph: {
        title: socialTitle,
        description,
        url: `/p/${slug}`,
        siteName: siteConfig.name,
        locale: "en_IN",
        type: "profile",
        images: [shareImage],
      },
      twitter: {
        card: "summary_large_image",
        site: siteConfig.handle,
        title: socialTitle,
        description,
        images: [shareImage],
      },
    };
  } catch {
    return {};
  }
}

type SocialVideoEmbed = {
  aspectClassName: string;
  containerClassName: string;
  embedUrl: string;
  label: string;
  title: string;
};

type PublicPhotographerPageProps = {
  params: Promise<{
    slug: string;
  }>;
  searchParams: Promise<{
    preview?: string;
  }>;
};

function formatStartingPrice(price: number | string | null | undefined) {
  if (typeof price === "number") {
    return `\u20B9${price.toLocaleString("en-IN")}`;
  }

  if (typeof price === "string" && price.trim()) {
    return `\u20B9${price}`;
  }

  return "Custom pricing";
}

function formatAverageCharge(price: number | null) {
  if (price === null) {
    return "Custom pricing";
  }

  const roundedPrice = Math.round(price / 500) * 500;
  return `\u20B9${roundedPrice.toLocaleString("en-IN")}`;
}

function SocialVideoEmbedCard({ embed }: { embed: SocialVideoEmbed }) {
  return (
    <div
      className={`overflow-hidden rounded-md border border-slate-200 bg-slate-950 ${embed.containerClassName}`}
    >
      <div className={embed.aspectClassName}>
        <iframe
          src={embed.embedUrl}
          title={embed.title}
          className="h-full w-full border-0"
          loading="lazy"
          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
    </div>
  );
}

export default async function PublicPhotographerPage({
  params,
  searchParams,
}: PublicPhotographerPageProps) {
  const { slug } = await params;
  const { preview } = await searchParams;
  const isPreview = preview === "1";
  const requestHeaders = await headers();
  const [session, currentPhotographer] = await Promise.all([
    getAuthSession({ headers: requestHeaders }),
    getCurrentPhotographer(requestHeaders),
  ]);

  try {
    const isAuthenticated = Boolean(session?.user) || isPreview;

    const photographer = isPreview
      ? await getPreviewPhotographerBySlug(slug)
      : await getPublicPhotographerBySlug(slug, {
          includeContactDetails: isAuthenticated,
        });

    const isOwnProfile = currentPhotographer?.id === photographer.id;

    // Crawlers and link prefetches render the page too; only count people.
    const isPrefetch =
      requestHeaders.get("next-router-prefetch") === "1" ||
      requestHeaders.get("purpose") === "prefetch" ||
      requestHeaders.get("sec-purpose")?.includes("prefetch") === true;
    const countsAsView =
      !isOwnProfile &&
      !isPreview &&
      !isPrefetch &&
      !isBotUserAgent(requestHeaders.get("user-agent"));

    if (countsAsView) {
      void recordProfileView({
        photographerId: photographer.id,
        viewerUserId: session?.user?.id ?? null,
      });
    }

    const [
      isBookmarked,
      enquiryConfig,
      customServices,
      reviews,
      availability,
      packages,
      proBadge,
    ] = await Promise.all([
      session?.user
        ? hasBookmarkByUserId(session.user.id, "photographer", photographer.id)
        : false,
      getProfileEnquiryConfig(photographer.id),
      getPublicCustomServices(photographer.id),
      getPublicReviews(photographer.id),
      isPreview ? null : getPublicBusyDates(photographer.id),
      getPublicPackages(photographer.id),
      hasProBadge(photographer.id),
    ]);
    const servicesBySpeciality = new Map<string, typeof customServices>();
    for (const service of customServices) {
      servicesBySpeciality.set(service.specialityId, [
        ...(servicesBySpeciality.get(service.specialityId) ?? []),
        service,
      ]);
    }

    const initialBookmarkStore = sanitizeBookmarkStore({
      photographer: isBookmarked ? [photographer.id] : [],
    });

    const location = photographer.locationCity
      ? `${photographer.locationCity}, ${formatPhotographerCountry(
          photographer.locationCountry,
        )}`
      : formatPhotographerCountry(photographer.locationCountry);
    const loginHref = buildAuthRedirectPath("/login", {
      callbackUrl: `/p/${slug}`,
    });
    const phoneHref = photographer.contact?.phone.replace(/[^\d+]/g, "") ?? "";
    const acceptingEnquiries = enquiryConfig.acceptingEnquiries;
    const initials = getProfileInitials(photographer.name);
    const profileName = photographer.name ?? "Photographer";
    const youtubeVideoEmbedUrl = getYouTubeVideoEmbedUrl(
      photographer.youtubeVideoUrl,
    );
    const socialVideoEmbeds: SocialVideoEmbed[] = [];
    const averageStartingPrice =
      photographer.specialities.length > 0
        ? Math.round(
            photographer.specialities.reduce(
              (total, speciality) => total + speciality.startingPrice,
              0,
            ) / photographer.specialities.length,
          )
        : null;
    const instagramHref = photographer.instagramReelUrl?.trim() || null;

    const photographerJsonLd = {
      "@context": "https://schema.org",
      "@type": "ProfessionalService",
      name: profileName,
      url: `${siteConfig.url}/p/${slug}`,
      image: photographer.avatar ?? photographer.uploads[0]?.imageUrl,
      description: buildPhotographerShareDescription(photographer, 300),
      address: photographer.locationCity
        ? {
            "@type": "PostalAddress",
            addressLocality: photographer.locationCity,
            addressCountry: formatPhotographerCountry(
              photographer.locationCountry,
            ),
          }
        : undefined,
      sameAs: instagramHref ? [instagramHref] : undefined,
      aggregateRating:
        reviews.count > 0
          ? {
              "@type": "AggregateRating",
              ratingValue: reviews.average,
              reviewCount: reviews.count,
              bestRating: 5,
              worstRating: 1,
            }
          : undefined,
      review:
        reviews.count > 0
          ? reviews.reviews.slice(0, 5).map((review) => ({
              "@type": "Review",
              author: { "@type": "Person", name: review.name },
              datePublished: new Date(review.submittedAt)
                .toISOString()
                .slice(0, 10),
              reviewBody: review.text,
              reviewRating: {
                "@type": "Rating",
                ratingValue: review.rating,
                bestRating: 5,
              },
            }))
          : undefined,
      priceRange:
        averageStartingPrice !== null
          ? `From Rs. ${averageStartingPrice}`
          : undefined,
      makesOffer: [
        ...packages
          .filter((pkg) => pkg.price != null)
          .map((pkg) => ({
            "@type": "Offer",
            name: pkg.name,
            itemOffered: { "@type": "Service", name: pkg.name },
            priceCurrency: "INR",
            price: pkg.price,
          })),
        ...photographer.specialities.map((speciality) => ({
          "@type": "Offer",
          itemOffered: { "@type": "Service", name: speciality.name },
          priceCurrency: "INR",
          price: speciality.startingPrice,
        })),
      ],
    };

    if (youtubeVideoEmbedUrl) {
      socialVideoEmbeds.push({
        aspectClassName: "aspect-video",
        containerClassName: "",
        embedUrl: youtubeVideoEmbedUrl,
        label: "YouTube video",
        title: `${profileName} YouTube video`,
      });
    }

    const youtubeEmbeds = socialVideoEmbeds.filter((embed) =>
      embed.label.toLowerCase().includes("youtube"),
    );

    const otherEmbeds = socialVideoEmbeds.filter((embed) => {
      const label = embed.label.toLowerCase();

      return !label.includes("youtube");
    });

    return (
      <>
        <Navbar session={session} />
        <MobileBottomNav session={session} />

        {countsAsView ? (
          <ProfileViewBeacon photographerId={photographer.id} />
        ) : null}
        <BookmarkProvider initialStore={initialBookmarkStore} session={session}>
          {!isOwnProfile ? (
            <div
              className="fixed inset-x-0 z-40 mx-4 flex items-center gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2 shadow-[0_8px_30px_-8px_rgba(15,23,42,0.25)] backdrop-blur md:hidden"
              style={{
                bottom: "calc(4rem + env(safe-area-inset-bottom) + 0.75rem)",
              }}
            >
              {!acceptingEnquiries ? (
                <EnquiriesPausedNotice className="h-11 flex-1 rounded-xl border-0" />
              ) : null}
              {acceptingEnquiries ? (
                <ProfileEnquiryButton
                  photographerId={photographer.id}
                  photographerName={photographer.name ?? "the photographer"}
                  config={enquiryConfig}
                  className="h-11 flex-1 rounded-xl"
                />
              ) : null}
              {acceptingEnquiries &&
              (photographer.contact?.phone ||
                (!isAuthenticated && photographer.hasPublicContact)) ? (
                <Button
                  asChild
                  variant="outline"
                  className="h-11 rounded-xl border-slate-200"
                >
                  <ContactActionButton
                    href={isAuthenticated ? `tel:${phoneHref}` : loginHref}
                    method="call"
                    photographerId={photographer.id}
                    shouldTrack={isAuthenticated}
                  >
                    <Phone className="size-4" />
                    Call
                  </ContactActionButton>
                </Button>
              ) : null}
            </div>
          ) : null}

          <main className="min-h-screen text-slate-900 pb-16 max-md:bg-neutral-50 max-md:pb-32">
            {!isPreview ? (
              <script
                type="application/ld+json"
                // biome-ignore lint/security/noDangerouslySetInnerHtml: static JSON-LD, no user input
                dangerouslySetInnerHTML={{
                  __html: JSON.stringify(photographerJsonLd),
                }}
              />
            ) : null}
            {isPreview ? (
              <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 text-center text-sm font-medium text-amber-800">
                Preview only — this profile is not live on Photographers4U yet.
              </div>
            ) : null}
            <section className="border-b border-slate-200/80 sm:bg-white">
              <div className="mx-auto max-w-6xl px-4 pt-8 pb-6 sm:px-6 sm:py-10 lg:px-8 lg:py-14">
                <div className="flex flex-col items-center gap-6 text-center lg:flex-row lg:items-start lg:justify-between lg:text-left">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-col items-center gap-4 sm:gap-5 lg:flex-row lg:items-start">
                      {photographer.avatar ? (
                        <ProfileHeroAvatar
                          src={photographer.avatar}
                          alt={photographer.name ?? "Photographer"}
                        />
                      ) : (
                        <div className="flex size-20 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xl font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 sm:size-24 sm:text-2xl">
                          {initials}
                        </div>
                      )}

                      <div className="min-w-0 flex-1 pt-0.5">
                        <div className="flex flex-wrap items-center justify-center gap-2 lg:justify-start">
                          <h1
                            className={`text-2xl font-semibold tracking-tight text-slate-950 sm:text-4xl ${poppins.className}`}
                          >
                            {photographer.name ?? "Photographer"}
                          </h1>
                          <PhotographerVerificationBadge
                            status={photographer.status}
                          />
                          {proBadge ? (
                            <span className="rounded-full bg-gradient-to-r from-amber-400 to-orange-500 px-2 py-0.5 text-xs font-semibold text-white shadow-sm">
                              Pro
                            </span>
                          ) : null}
                        </div>

                        <div className="mt-3 flex items-center justify-center gap-6 lg:justify-start">
                          {reviews.count > 0 ? (
                            <div className="text-center lg:text-left">
                              <p className="flex items-center justify-center gap-1 text-base font-semibold text-slate-950 lg:justify-start">
                                <Star className="size-4 fill-amber-400 text-amber-400" />
                                {reviews.average?.toFixed(1)}
                              </p>
                              <p className="text-xs text-slate-500">
                                {reviews.count} review
                                {reviews.count === 1 ? "" : "s"}
                              </p>
                            </div>
                          ) : null}
                          <div className="text-center lg:text-left">
                            <p className="text-base font-semibold text-slate-950">
                              {photographer.uploads.length}
                            </p>
                            <p className="text-xs text-slate-500">Work</p>
                          </div>
                          <div className="text-center lg:text-left">
                            <p className="text-base font-semibold text-slate-950">
                              {photographer.specialities.length}
                            </p>
                            <p className="text-xs text-slate-500">
                              Specialities
                            </p>
                          </div>
                          <div className="text-center lg:text-left">
                            <p className="text-base font-semibold text-slate-950">
                              {photographer.experienceYears ?? "—"}
                            </p>
                            <p className="text-xs text-slate-500">Years exp.</p>
                          </div>
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-sm text-slate-500 sm:text-[15px] lg:justify-start">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="size-3.5 text-slate-400" />
                            {location}
                          </span>
                          {averageStartingPrice !== null ? (
                            <>
                              <span className="text-slate-300">&bull;</span>
                              <span className="font-medium text-slate-700">
                                Avg. charge{" "}
                                {formatAverageCharge(averageStartingPrice)}
                              </span>
                            </>
                          ) : null}
                        </div>

                        {photographer.specialities.length > 0 && (
                          <div className="mt-4 flex flex-wrap justify-center gap-2 lg:justify-start">
                            {photographer.specialities.map((speciality) => (
                              <span
                                key={speciality.id}
                                className="inline-flex items-center rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700"
                              >
                                {speciality.name}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-row flex-wrap items-center justify-center gap-2.5 lg:justify-end">
                    {isOwnProfile ? (
                      <>
                        <Button asChild className="rounded-full px-5">
                          <Link href="/studio/profile">
                            <Pencil className="size-3.5" />
                            Edit profile
                          </Link>
                        </Button>

                        <Button
                          asChild
                          variant="outline"
                          className="rounded-full px-5"
                        >
                          <Link href="/studio/profile/portfolio">
                            <Plus className="size-3.5" />
                            Add work
                          </Link>
                        </Button>

                        {!acceptingEnquiries ? (
                          <Link
                            href="/studio/enquiries"
                            className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-4 py-2 text-sm font-medium text-amber-900 ring-1 ring-amber-200 hover:bg-amber-100"
                          >
                            <CirclePause className="size-3.5" aria-hidden />
                            Enquiries paused
                          </Link>
                        ) : null}
                      </>
                    ) : !acceptingEnquiries ? (
                      <EnquiriesPausedNotice className="max-md:hidden" />
                    ) : (
                      <>
                        <ProfileEnquiryButton
                          photographerId={photographer.id}
                          photographerName={
                            photographer.name ?? "the photographer"
                          }
                          config={enquiryConfig}
                          className="max-md:hidden"
                        />
                        {(photographer.contact?.phone ||
                          (!isAuthenticated &&
                            photographer.hasPublicContact)) && (
                          <div className="flex items-center gap-2 max-md:hidden">
                            <Button
                              asChild
                              variant="outline"
                              className="rounded-full px-5"
                            >
                              <ContactActionButton
                                href={
                                  isAuthenticated
                                    ? `tel:${phoneHref}`
                                    : loginHref
                                }
                                method="call"
                                photographerId={photographer.id}
                                shouldTrack={isAuthenticated}
                              >
                                <Phone className="size-3.5" />
                                Call
                              </ContactActionButton>
                            </Button>

                            {isAuthenticated && photographer.contact?.phone ? (
                              <span className="text-sm font-medium text-slate-700">
                                {photographer.contact.phone}
                              </span>
                            ) : null}
                          </div>
                        )}
                      </>
                    )}

                    <ShareProfileButton
                      path={`/p/${slug}`}
                      title={profileName}
                    />

                    {!isOwnProfile ? (
                      <BookmarkButton
                        identifier="photographer"
                        value={photographer.id}
                        size="icon-lg"
                      />
                    ) : null}
                  </div>
                </div>
              </div>
            </section>

            {availability ? (
              <section className="mx-auto max-w-6xl px-4 pt-6 pb-4 sm:px-6 lg:px-8">
                <AvailabilityChecker
                  busy={availability.busy}
                  from={availability.from}
                  to={availability.to}
                  photographerId={photographer.id}
                  photographerName={profileName}
                  config={enquiryConfig}
                  acceptingEnquiries={acceptingEnquiries}
                />
              </section>
            ) : null}

            <section>
              <Tabs defaultValue="images" className="space-y-6">
                <div className="border-b p-1">
                  <TabsList className="mx-auto w-full flex max-w-6xl rounded-none bg-transparent px-4 pb-10 p-0 sm:px-10 lg:px-12">
                    <TabsTrigger
                      value="images"
                      className="w-full rounded px-4 py-3.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-white"
                    >
                      Work
                    </TabsTrigger>
                    <TabsTrigger
                      value="about"
                      className="w-full rounded px-4 py-3.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-white"
                    >
                      About
                    </TabsTrigger>
                    {packages.length > 0 ? (
                      <TabsTrigger
                        value="packages"
                        className="w-full rounded px-4 py-3.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-white"
                      >
                        Packages
                      </TabsTrigger>
                    ) : null}
                    <TabsTrigger
                      value="reviews"
                      className="w-full rounded px-4 py-3.5 text-sm data-[state=active]:bg-primary data-[state=active]:text-white"
                    >
                      Reviews{reviews.count > 0 ? ` (${reviews.count})` : ""}
                    </TabsTrigger>
                  </TabsList>
                </div>

                <div className="mx-auto mt-0 max-w-6xl px-4 pb-10 sm:px-10 lg:px-12">
                  <TabsContent value="images" className="mt-0">
                    <div>
                      {photographer.uploads.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50 px-6 py-16 text-center text-sm text-slate-400">
                          Portfolio images will appear here soon.
                        </div>
                      ) : (
                        <PhotographerWorkGallery
                          uploads={photographer.uploads}
                          photographerName={profileName}
                        />
                      )}
                    </div>
                  </TabsContent>

                  {packages.length > 0 ? (
                    <TabsContent value="packages" className="mt-0">
                      <PublicPackages
                        packages={packages}
                        enquire={
                          acceptingEnquiries ? (
                            <ProfileEnquiryButton
                              photographerId={photographer.id}
                              photographerName={profileName}
                              config={enquiryConfig}
                              className="w-full rounded-xl"
                            />
                          ) : null
                        }
                      />
                    </TabsContent>
                  ) : null}

                  <TabsContent value="reviews" className="mt-0">
                    <PublicReviews
                      data={reviews}
                      photographerName={profileName}
                    />
                  </TabsContent>

                  <TabsContent value="about" className="mt-0">
                    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px]">
                      <div className="space-y-10">
                        <section>
                          <div className="border-b border-slate-200 pb-5">
                            <h2
                              className={`text-xl font-semibold tracking-tight text-slate-950 ${poppins.className}`}
                            >
                              Profile
                            </h2>
                            <p className="mt-1 text-sm text-slate-500">
                              A quick overview of the photographer and their
                              work.
                            </p>
                          </div>

                          <div className="grid gap-6 border-b border-slate-200 py-6 sm:grid-cols-2">
                            <div>
                              <p className="text-xs font-medium text-slate-500">
                                Location
                              </p>
                              <p className="mt-2 text-sm font-medium text-slate-800">
                                {location}
                              </p>
                            </div>

                            <div>
                              <p className="text-xs font-medium text-slate-500">
                                Experience
                              </p>
                              <p className="mt-2 text-sm font-medium text-slate-800">
                                {formatPhotographerExperience(
                                  photographer.experienceYears,
                                )}
                              </p>
                            </div>
                          </div>
                        </section>

                        {photographer.bio?.trim() && (
                          <section>
                            <p className="text-sm font-semibold text-slate-950">
                              About
                            </p>
                            <p className="mt-3 max-w-3xl text-sm leading-7 text-slate-600 sm:text-[15px]">
                              {photographer.bio}
                            </p>
                          </section>
                        )}

                        {instagramHref ? (
                          <section className="border-t border-slate-200 pt-7">
                            <div className="mb-5">
                              <p className="text-sm font-semibold text-slate-950">
                                Instagram
                              </p>
                              <p className="mt-1 text-sm text-slate-500">
                                Check more on Instagram.
                              </p>
                            </div>

                            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                  <p className="text-sm font-medium text-slate-900">
                                    More reels and recent updates
                                  </p>
                                  <p className="mt-1 text-sm text-slate-500">
                                    Open Instagram to explore more from this
                                    photographer.
                                  </p>
                                </div>

                                <Button
                                  asChild
                                  variant="outline"
                                  className="rounded-full px-4 h-fit py-2"
                                >
                                  <Link
                                    href={instagramHref}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    <Image
                                      src="/instagram-colored.svg"
                                      alt=""
                                      width={16}
                                      height={16}
                                      className="size-4"
                                      aria-hidden="true"
                                    />
                                    Check more on Instagram
                                  </Link>
                                </Button>
                              </div>
                            </div>
                          </section>
                        ) : null}

                        {socialVideoEmbeds.length > 0 ? (
                          <section className="border-t border-slate-200 pt-7">
                            <div className="mb-5">
                              <p className="text-sm font-semibold text-slate-950">
                                {socialVideoEmbeds.length > 1
                                  ? "Featured videos"
                                  : "Featured video"}
                              </p>
                              <p className="mt-1 text-sm text-slate-500">
                                Recent work shared across social platforms.
                              </p>
                            </div>

                            <div className="space-y-5">
                              {youtubeEmbeds.map((embed) => (
                                <SocialVideoEmbedCard
                                  key={embed.embedUrl}
                                  embed={{
                                    ...embed,
                                    aspectClassName: "aspect-video",
                                    containerClassName: "",
                                  }}
                                />
                              ))}

                              {otherEmbeds.map((embed) => (
                                <SocialVideoEmbedCard
                                  key={embed.embedUrl}
                                  embed={embed}
                                />
                              ))}
                            </div>
                          </section>
                        ) : null}
                      </div>

                      <aside>
                        <div className="border-b border-slate-200 pb-5">
                          <h2
                            className={`text-xl font-semibold tracking-tight text-slate-950 ${poppins.className}`}
                          >
                            Specialities
                          </h2>
                          <p className="mt-1 text-sm text-slate-500">
                            Services and starting prices.
                          </p>
                        </div>

                        {photographer.specialities.length === 0 ? (
                          <div className="border-b border-slate-200 py-8">
                            <p className="text-sm text-slate-400">
                              No specialities listed yet.
                            </p>
                          </div>
                        ) : (
                          <div className="divide-y divide-slate-200">
                            {photographer.specialities.map((speciality) => (
                              <div key={speciality.id} className="py-4">
                                <div className="flex items-start justify-between gap-4">
                                  <div className="min-w-0">
                                    <p className="text-sm font-medium text-slate-950">
                                      {speciality.name}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-500">
                                      Service speciality
                                    </p>
                                  </div>

                                  <p className="shrink-0 text-sm font-medium text-slate-800">
                                    {formatStartingPrice(
                                      speciality.startingPrice,
                                    )}
                                  </p>
                                </div>
                                {(servicesBySpeciality.get(speciality.id) ?? [])
                                  .length > 0 && (
                                  <ul className="mt-3 space-y-2 border-l-2 border-slate-100 pl-3">
                                    {(
                                      servicesBySpeciality.get(speciality.id) ??
                                      []
                                    ).map((service) => (
                                      <li
                                        key={service.id}
                                        className="flex items-start justify-between gap-4 text-sm"
                                      >
                                        <span className="min-w-0 text-slate-700">
                                          {service.name}
                                        </span>
                                        <span className="shrink-0 text-slate-600">
                                          {formatStartingPrice(
                                            service.startingPrice ?? 0,
                                          )}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </aside>
                    </div>
                  </TabsContent>
                </div>
              </Tabs>
            </section>
          </main>
        </BookmarkProvider>

        <Footer />
      </>
    );
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound();
    }

    throw error;
  }
}
