import dynamic from "next/dynamic";
import { headers } from "next/headers";
import { CityDirectory } from "@/components/city-directory";
import { Footer } from "@/components/footer";
import { JoinCommunitySection } from "@/components/join-community-section";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import Navbar from "@/components/navbar";
import { PhotographersBrowser } from "@/components/photographers-browser/photographers-browser";
import { sanitizeBookmarkStore } from "@/lib/bookmark-store";
import { BookmarkProvider } from "@/lib/bookmarks-context";
import {
  DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS,
  getPublicPhotographerExploreFilters,
  getPublicPhotographerExplorePageFromParams,
  hasActivePublicPhotographerExploreFilters,
  PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE,
} from "@/lib/public-photographer-explore";
import { getAuthSession } from "@/server/auth/session";
import { getBookmarkValuesByIdentifier } from "@/server/services/bookmark";
import {
  getPublicFeaturedPhotographers,
  getPublicPhotographerExplorePage,
} from "@/server/services/photographer";
import { getSpecialityFilterOptions } from "@/server/services/speciality";

const FAQSection = dynamic(() => import("@/components/faq-section"));

type HomePageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function HomePage({ searchParams }: HomePageProps) {
  const requestHeaders = await headers();
  const params = await searchParams;
  const initialFilters = getPublicPhotographerExploreFilters(params);
  const requestedPage = getPublicPhotographerExplorePageFromParams(params);
  const hasActiveFilters =
    hasActivePublicPhotographerExploreFilters(initialFilters);

  const sessionPromise = getAuthSession({ headers: requestHeaders });
  const bookmarkedPhotographerIdsPromise = sessionPromise.then((session) =>
    session?.user
      ? getBookmarkValuesByIdentifier(session.user.id, "photographer")
      : [],
  );

  const [
    initialPage,
    session,
    bookmarkedPhotographerIds,
    specialities,
    featuredPhotographers,
    communityPage,
  ] = await Promise.all([
    getPublicPhotographerExplorePage(initialFilters, {
      page: 1,
      pageSize: requestedPage * PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE,
    }),
    sessionPromise,
    bookmarkedPhotographerIdsPromise,
    getSpecialityFilterOptions(),
    getPublicFeaturedPhotographers(),
    // The community marquee should not change with the visitor's search, so
    // only fetch a separate unfiltered page when filters are applied.
    hasActiveFilters
      ? getPublicPhotographerExplorePage(
          DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS,
          { page: 1, pageSize: PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE },
        )
      : null,
  ]);

  const initialLoadedPageCount = Math.max(
    1,
    Math.ceil(
      initialPage.photographers.length / PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE,
    ),
  );
  const initialBookmarkStore = sanitizeBookmarkStore({
    photographer: bookmarkedPhotographerIds,
  });
  const communityPhotographers = (communityPage ?? initialPage).photographers
    .slice(0, PUBLIC_PHOTOGRAPHER_EXPLORE_PAGE_SIZE)
    .filter(
      (
        photographer,
      ): photographer is typeof photographer & { avatar: string } =>
        Boolean(photographer.avatar),
    );

  return (
    <>
      <Navbar session={session} />
      <MobileBottomNav session={session} />
      {/* overflow-x-clip (not hidden) keeps the sticky search bar working while
          trimming its full-bleed background at the viewport edge. */}
      <main className="min-h-screen overflow-x-clip text-slate-900 max-md:bg-neutral-50">
        <section
          id="photographers"
          className="mx-auto flex w-full max-w-7xl scroll-mt-20 flex-col gap-6 px-4 pt-6 pb-16 sm:px-6 sm:pt-10 lg:px-8"
        >
          <BookmarkProvider
            initialStore={initialBookmarkStore}
            session={session}
          >
            <PhotographersBrowser
              initialFilters={initialFilters}
              initialLoadedPageCount={initialLoadedPageCount}
              initialPage={initialPage}
              availableSpecialities={specialities}
              featuredPhotographers={featuredPhotographers}
            />
          </BookmarkProvider>
        </section>

        <CityDirectory />

        <FAQSection />

        <JoinCommunitySection photographers={communityPhotographers} />
      </main>
      <div className="pt-16 pb-16 max-md:pb-32" />
      <Footer />
    </>
  );
}
