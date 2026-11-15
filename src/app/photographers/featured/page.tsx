import { ArrowLeft, Sparkles } from "lucide-react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { ExplorePhotographerCard } from "@/components/explore-photographer-card";
import { Footer } from "@/components/footer";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import Navbar from "@/components/navbar";
import { siteConfig } from "@/config/site";
import { sanitizeBookmarkStore } from "@/lib/bookmark-store";
import { BookmarkProvider } from "@/lib/bookmarks-context";
import { getAuthSession } from "@/server/auth/session";
import { getBookmarkValuesByIdentifier } from "@/server/services/bookmark";
import { getPublicFeaturedPhotographers } from "@/server/services/photographer";

const title = "Featured Photographers";
const description =
  "Hand-picked photographers recommended by the Photographers4U team for standout work and reliability.";

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: "/photographers/featured" },
  openGraph: {
    title: `${title} | ${siteConfig.name}`,
    description,
    url: "/photographers/featured",
    images: [siteConfig.ogImage],
  },
};

export default async function FeaturedPhotographersPage() {
  const requestHeaders = await headers();
  const sessionPromise = getAuthSession({ headers: requestHeaders });
  const [session, photographers, bookmarkedPhotographerIds] = await Promise.all(
    [
      sessionPromise,
      getPublicFeaturedPhotographers(),
      sessionPromise.then((session) =>
        session?.user
          ? getBookmarkValuesByIdentifier(session.user.id, "photographer")
          : [],
      ),
    ],
  );
  const initialBookmarkStore = sanitizeBookmarkStore({
    photographer: bookmarkedPhotographerIds,
  });

  return (
    <>
      <Navbar session={session} />
      <MobileBottomNav session={session} />
      <main className="min-h-screen pb-16 max-md:bg-neutral-50 max-md:pb-32">
        <section className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 transition hover:text-slate-950"
          >
            <ArrowLeft className="size-4" />
            All photographers
          </Link>

          <div className="mt-4 mb-8">
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-slate-950 sm:text-3xl">
              Featured photographers
              <Sparkles className="size-6 text-amber-500" aria-hidden />
            </h1>
            <p className="mt-1.5 text-sm text-slate-600 sm:text-base">
              Hand-picked by our team for standout work and reliability.
              {photographers.length > 0
                ? ` ${photographers.length} photographer${photographers.length === 1 ? "" : "s"}.`
                : ""}
            </p>
          </div>

          {photographers.length > 0 ? (
            <BookmarkProvider
              initialStore={initialBookmarkStore}
              session={session}
            >
              <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
                {photographers.map((photographer, index) => (
                  <ExplorePhotographerCard
                    key={photographer.id}
                    photographer={photographer}
                    priority={index < 4}
                  />
                ))}
              </div>
            </BookmarkProvider>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white px-6 py-12 text-center">
              <h2 className="text-xl font-semibold text-slate-950">
                No featured photographers right now
              </h2>
              <p className="mt-2 text-slate-600">
                Check back soon, or browse every verified photographer.
              </p>
              <Link
                href="/"
                className="mt-5 inline-flex h-10 items-center rounded-full bg-slate-900 px-5 text-sm font-medium text-white hover:bg-slate-800"
              >
                Browse all photographers
              </Link>
            </div>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
