import { redirect } from "next/navigation";
import type { SearchParamsRecord } from "@/lib/search-params";

/** Moved to P4U Studio; kept so old links keep working (range included). */
export default async function LegacyOverviewRedirect({
  searchParams,
}: {
  searchParams: Promise<SearchParamsRecord>;
}) {
  const { range } = await searchParams;
  redirect(
    typeof range === "string"
      ? `/studio/profile/insights?range=${encodeURIComponent(range)}`
      : "/studio/profile/insights",
  );
}
