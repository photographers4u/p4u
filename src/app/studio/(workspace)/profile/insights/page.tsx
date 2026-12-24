import type { Metadata } from "next";
import { headers } from "next/headers";
import { ProfileInsights } from "@/components/studio/profile-insights";
import { ProfileNav } from "@/components/studio/profile-nav";
import { RankingTips } from "@/components/studio/ranking-tips";
import {
  buildDashboardOverviewHref,
  getDashboardOverviewRangeFilters,
} from "@/lib/dashboard-overview-range";
import type { SearchParamsRecord } from "@/lib/search-params";
import { getApprovedPhotographerPanelData } from "@/server/services/photographer-panel";
import { getRankingTips } from "@/server/services/photographer-ranking";

type DashboardOverviewPageProps = {
  searchParams: Promise<SearchParamsRecord>;
};

export const metadata: Metadata = { title: "Profile insights" };

export default async function StudioProfileInsightsPage({
  searchParams,
}: DashboardOverviewPageProps) {
  const requestHeaders = await headers();
  const { photographer } =
    await getApprovedPhotographerPanelData(requestHeaders);
  const { range } = getDashboardOverviewRangeFilters(await searchParams);
  const tips = photographer.isPublished
    ? await getRankingTips(photographer.id)
    : null;

  return (
    <div className="space-y-8">
      <ProfileNav
        active="insights"
        subtitle="How your Photographers4U profile is performing and who's reaching out."
        publicSlug={photographer.isPublished ? photographer.slug : null}
      />
      {tips ? <RankingTips tips={tips} /> : null}
      <ProfileInsights
        photographerId={photographer.id}
        range={range}
        buildRangeHref={buildDashboardOverviewHref}
      />
    </div>
  );
}
