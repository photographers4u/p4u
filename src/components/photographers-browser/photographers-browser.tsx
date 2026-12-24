"use client";

import type { InferResponseType } from "hono/client";
import { useQueryStates } from "nuqs";
import {
  type FormEvent,
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { trackSearch } from "@/lib/analytics/client";
import { apiClient } from "@/lib/api-client";
import { readApiResponse } from "@/lib/api-response";
import {
  buildPublicPhotographerExploreApiQuery,
  DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS,
  getPublicPhotographerExploreDialogFilterCount,
  hasActivePublicPhotographerExploreFilters,
  normalizePublicPhotographerExploreFilters,
  normalizePublicPhotographerExplorePage,
  type PublicPhotographerExploreFilters,
  publicPhotographerExploreQueryStateParsers,
} from "@/lib/public-photographer-explore";
import type { PublicPhotographerExploreEntry } from "@/server/services/photographer";
import type { SpecialityFilterOption } from "@/server/services/speciality";
import {
  ALL_PHOTOGRAPHERS_ANCHOR_ID,
  FeaturedPhotographersRow,
} from "./featured-photographers-row";
import { PhotographersBrowserHero } from "./photographers-browser-hero";
import { PhotographersBrowserResults } from "./photographers-browser-results";
import {
  PhotographersBrowserSummary,
  PhotographersBrowserToolbar,
} from "./photographers-browser-toolbar";
import type { PhotographersBrowserDialogFilters } from "./photographers-browser-types";

type PhotographersExploreResponse = InferResponseType<
  typeof apiClient.photographers.explore.$get,
  200
>;

function areFiltersEqual(
  left: PublicPhotographerExploreFilters,
  right: PublicPhotographerExploreFilters,
) {
  return (
    left.query === right.query &&
    left.budget === right.budget &&
    left.date === right.date &&
    left.sort === right.sort &&
    left.experience === right.experience &&
    left.location === right.location &&
    left.specialities.length === right.specialities.length &&
    left.specialities.every(
      (speciality, index) => speciality === right.specialities[index],
    )
  );
}

function createDialogFilters(
  filters: PublicPhotographerExploreFilters,
): PhotographersBrowserDialogFilters {
  return {
    budget: filters.budget,
    date: filters.date,
    experience: filters.experience,
    location: filters.location,
    specialities: [...filters.specialities],
  };
}

export function PhotographersBrowser({
  initialFilters,
  initialLoadedPageCount,
  initialPage,
  availableSpecialities,
  featuredPhotographers = [],
}: {
  initialFilters: PublicPhotographerExploreFilters;
  initialLoadedPageCount: number;
  initialPage: PhotographersExploreResponse;
  availableSpecialities: SpecialityFilterOption[];
  featuredPhotographers?: PublicPhotographerExploreEntry[];
}) {
  const abortControllerRef = useRef<AbortController | null>(null);
  const committedStateRef = useRef({
    filters: initialFilters,
    page: initialLoadedPageCount,
  });
  const [urlState, setUrlState] = useQueryStates(
    publicPhotographerExploreQueryStateParsers,
  );
  const [photographers, setPhotographers] = useState(initialPage.photographers);
  const [appliedFilters, setAppliedFilters] = useState(initialFilters);
  const [currentPage, setCurrentPage] = useState(initialLoadedPageCount);
  const [hasMore, setHasMore] = useState(initialPage.hasMore);
  const [searchInput, setSearchInput] = useState(initialFilters.query);
  const [dialogFilters, setDialogFilters] = useState(
    createDialogFilters(initialFilters),
  );
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [totalCount, setTotalCount] = useState(initialPage.totalCount);

  const specialityLabelMap = useMemo(
    () =>
      new Map(
        availableSpecialities.map((speciality) => [
          speciality.slug,
          speciality.name,
        ]),
      ),
    [availableSpecialities],
  );

  const urlFilters = useMemo(
    () =>
      normalizePublicPhotographerExploreFilters({
        budget: urlState.budget,
        date: urlState.date,
        experience: urlState.experience,
        location: urlState.location,
        query: urlState.q,
        sort: urlState.sort,
        specialities: urlState.speciality,
      }),
    [
      urlState.budget,
      urlState.date,
      urlState.experience,
      urlState.location,
      urlState.q,
      urlState.sort,
      urlState.speciality,
    ],
  );
  const urlPage = normalizePublicPhotographerExplorePage(urlState.page);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    committedStateRef.current = {
      filters: appliedFilters,
      page: currentPage,
    };
  }, [appliedFilters, currentPage]);

  async function updateUrlState(
    nextFilters: PublicPhotographerExploreFilters,
    page = 1,
    history: "push" | "replace" = "push",
  ) {
    await setUrlState(
      {
        budget: nextFilters.budget,
        date: nextFilters.date,
        experience: nextFilters.experience,
        location: nextFilters.location,
        page,
        q: nextFilters.query,
        sort: nextFilters.sort,
        speciality: nextFilters.specialities,
      },
      {
        history,
        scroll: false,
      },
    );
  }

  async function requestExplorePage(
    filters: PublicPhotographerExploreFilters,
    page: number,
    signal: AbortSignal,
  ) {
    const response = await apiClient.photographers.explore.$get(
      {
        query: buildPublicPhotographerExploreApiQuery(filters, {
          page,
        }),
      },
      {
        init: { signal },
      },
    );

    const { errorMessage, payload } =
      await readApiResponse<PhotographersExploreResponse>(response);

    if (!response.ok || !payload) {
      throw new Error(errorMessage ?? "Couldn't refresh photographers.");
    }

    return payload;
  }

  async function restoreCommittedUrlState() {
    const { filters, page } = committedStateRef.current;

    await updateUrlState(filters, page, "replace");
  }

  async function fetchPhotographersPage(
    filters: PublicPhotographerExploreFilters,
    page: number,
    mode: "append" | "replace",
  ) {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (mode === "append") {
      setIsLoadingMore(true);
    } else {
      setIsRefreshing(true);
    }

    try {
      const payload = await requestExplorePage(
        filters,
        page,
        controller.signal,
      );

      startTransition(() => {
        setPhotographers((current) =>
          mode === "append"
            ? [...current, ...payload.photographers]
            : payload.photographers,
        );
        setCurrentPage(payload.page);
        setHasMore(payload.hasMore);
        setTotalCount(payload.totalCount);

        if (mode === "replace") {
          setAppliedFilters(filters);
          setSearchInput(filters.query);
          setDialogFilters(createDialogFilters(filters));
        }
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }

      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn't refresh photographers.",
      );

      if (abortControllerRef.current === controller) {
        void restoreCommittedUrlState();
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }

      if (mode === "append") {
        setIsLoadingMore(false);
      } else {
        setIsRefreshing(false);
      }
    }
  }

  async function fetchPhotographersUpToPage(
    filters: PublicPhotographerExploreFilters,
    targetPage: number,
  ) {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsRefreshing(true);

    try {
      const nextPage = Math.max(1, targetPage);
      let mergedPhotographers: PhotographersExploreResponse["photographers"] =
        [];
      let lastPayload: PhotographersExploreResponse | null = null;

      for (let page = 1; page <= nextPage; page += 1) {
        lastPayload = await requestExplorePage(
          filters,
          page,
          controller.signal,
        );
        mergedPhotographers = [
          ...mergedPhotographers,
          ...lastPayload.photographers,
        ];
      }

      if (!lastPayload) {
        return;
      }

      startTransition(() => {
        setPhotographers(mergedPhotographers);
        setCurrentPage(lastPayload.page);
        setHasMore(lastPayload.hasMore);
        setTotalCount(lastPayload.totalCount);
        setAppliedFilters(filters);
        setSearchInput(filters.query);
        setDialogFilters(createDialogFilters(filters));
      });
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        return;
      }

      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn't refresh photographers.",
      );

      if (abortControllerRef.current === controller) {
        void restoreCommittedUrlState();
      }
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsRefreshing(false);
    }
  }

  useEffect(() => {
    const filtersChanged = !areFiltersEqual(appliedFilters, urlFilters);
    const pageChanged = currentPage !== urlPage;

    if (!filtersChanged && !pageChanged) {
      return;
    }

    if (!filtersChanged && pageChanged && urlPage === currentPage + 1) {
      void fetchPhotographersPage(urlFilters, urlPage, "append");
      return;
    }

    void fetchPhotographersUpToPage(urlFilters, urlPage);
  }, [appliedFilters, currentPage, urlFilters, urlPage]);

  // Website analytics: one "search" per new set of filters once its results
  // are in (the unfiltered default list isn't a search).
  const lastTrackedSearchRef = useRef<string | null>(null);
  useEffect(() => {
    if (isRefreshing) return;
    const key = JSON.stringify(appliedFilters);
    if (lastTrackedSearchRef.current === key) return;
    lastTrackedSearchRef.current = key;
    if (!hasActivePublicPhotographerExploreFilters(appliedFilters)) return;

    trackSearch({
      query: appliedFilters.query.trim().slice(0, 100) || null,
      location: appliedFilters.location,
      specialities: appliedFilters.specialities.slice(0, 20),
      experience: appliedFilters.experience,
      sort: appliedFilters.sort,
      resultCount: totalCount,
    });
  }, [appliedFilters, isRefreshing, totalCount]);

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    void updateUrlState(
      {
        ...appliedFilters,
        query: searchInput.trim(),
      },
      1,
      "push",
    );
  }

  function handleDialogOpen() {
    setDialogFilters(createDialogFilters(appliedFilters));
  }

  function handleDialogApply() {
    void updateUrlState(
      {
        ...appliedFilters,
        query: searchInput.trim(),
        budget: dialogFilters.budget,
        date: dialogFilters.date,
        experience: dialogFilters.experience,
        location: dialogFilters.location,
        specialities: dialogFilters.specialities,
      },
      1,
      "push",
    );
  }

  function handleSortChange(value: PublicPhotographerExploreFilters["sort"]) {
    void updateUrlState(
      {
        ...appliedFilters,
        sort: value,
      },
      1,
      "push",
    );
  }

  function toggleSpeciality(specialitySlug: string) {
    setDialogFilters((current) => {
      const isSelected = current.specialities.includes(specialitySlug);

      return {
        ...current,
        specialities: isSelected
          ? current.specialities.filter((slug) => slug !== specialitySlug)
          : [...current.specialities, specialitySlug],
      };
    });
  }

  function resetAllFilters() {
    setSearchInput(DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS.query);
    setDialogFilters({
      budget: null,
      date: null,
      experience: DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS.experience,
      location: DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS.location,
      specialities: [],
    });

    void updateUrlState(DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS, 1, "push");
  }

  function handleQuickSpecialityToggle(specialitySlug: string) {
    const isSelected = appliedFilters.specialities.includes(specialitySlug);

    void updateUrlState(
      {
        ...appliedFilters,
        specialities: isSelected
          ? appliedFilters.specialities.filter(
              (slug) => slug !== specialitySlug,
            )
          : [...appliedFilters.specialities, specialitySlug],
      },
      1,
      "push",
    );
  }

  function handleLocationChange(
    location: PublicPhotographerExploreFilters["location"],
  ) {
    void updateUrlState(
      {
        ...appliedFilters,
        query: searchInput.trim(),
        location,
      },
      1,
      "push",
    );
  }

  function clearQuery() {
    setSearchInput("");

    if (appliedFilters.query) {
      void updateUrlState({ ...appliedFilters, query: "" }, 1, "push");
    }
  }

  function clearExperience() {
    void updateUrlState({ ...appliedFilters, experience: null }, 1, "push");
  }

  function clearSpecialities() {
    if (appliedFilters.specialities.length === 0) {
      return;
    }

    void updateUrlState({ ...appliedFilters, specialities: [] }, 1, "push");
  }

  const dialogFilterCount = getPublicPhotographerExploreDialogFilterCount({
    budget: appliedFilters.budget,
    date: appliedFilters.date,
    experience: appliedFilters.experience,
    location: appliedFilters.location,
    sort: DEFAULT_PUBLIC_PHOTOGRAPHER_EXPLORE_FILTERS.sort,
    specialities: appliedFilters.specialities,
  });
  const hasActiveFilters =
    hasActivePublicPhotographerExploreFilters(appliedFilters);
  const isInteractionDisabled = isLoadingMore || isRefreshing;
  const visibleCount = photographers.length;
  const showFeatured = !hasActiveFilters && featuredPhotographers.length > 0;

  return (
    <>
      <PhotographersBrowserHero />

      <PhotographersBrowserToolbar
        appliedFilters={appliedFilters}
        availableSpecialities={availableSpecialities}
        dialogFilterCount={dialogFilterCount}
        dialogFilters={dialogFilters}
        isDialogOpen={isDialogOpen}
        isInteractionDisabled={isInteractionDisabled}
        isRefreshing={isRefreshing}
        onClearQuery={clearQuery}
        onClearSpecialities={clearSpecialities}
        onDialogApply={handleDialogApply}
        onDialogOpen={handleDialogOpen}
        onDialogOpenChange={setIsDialogOpen}
        onLocationChange={handleLocationChange}
        onQuickToggleSpeciality={handleQuickSpecialityToggle}
        onSearchInputChange={setSearchInput}
        onSearchSubmit={handleSearchSubmit}
        onSortChange={handleSortChange}
        onToggleSpeciality={toggleSpeciality}
        searchInput={searchInput}
        setDialogFilters={setDialogFilters}
        specialityLabelMap={specialityLabelMap}
      />

      {/* Curated picks only make sense on the unfiltered landing view; once
          someone searches or filters, the results are what they came for. */}
      {showFeatured ? (
        <FeaturedPhotographersRow photographers={featuredPhotographers} />
      ) : null}

      <div
        id={ALL_PHOTOGRAPHERS_ANCHOR_ID}
        className="scroll-mt-48 space-y-4 sm:space-y-5"
      >
        {showFeatured ? (
          <h2 className="text-xl font-semibold text-slate-950 sm:text-2xl">
            All photographers
          </h2>
        ) : null}

        <PhotographersBrowserSummary
          appliedFilters={appliedFilters}
          hasActiveFilters={hasActiveFilters}
          isInteractionDisabled={isInteractionDisabled}
          isRefreshing={isRefreshing}
          onClearExperience={clearExperience}
          onClearFilter={(key) =>
            void updateUrlState({ ...appliedFilters, [key]: null }, 1, "push")
          }
          onClearQuery={clearQuery}
          onLocationChange={handleLocationChange}
          onResetAllFilters={resetAllFilters}
          totalCount={totalCount}
        />

        <PhotographersBrowserResults
          currentPage={currentPage}
          hasActiveFilters={hasActiveFilters}
          hasMore={hasMore}
          isInteractionDisabled={isInteractionDisabled}
          isLoadingMore={isLoadingMore}
          onLoadMore={(nextPage) => {
            void updateUrlState(appliedFilters, nextPage, "replace");
          }}
          photographers={photographers}
          totalCount={totalCount}
          visibleCount={visibleCount}
        />
      </div>
    </>
  );
}
