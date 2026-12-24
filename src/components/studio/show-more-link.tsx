import type { Route } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  getSearchParamFirstValue,
  parsePositiveIntSearchParam,
  type SearchParamsRecord,
} from "@/lib/search-params";

export const LIST_PAGE_SIZE = 100;
const MAX_LIST_SIZE = 5000;

/**
 * How many rows a Studio list shows, from `?show=`. Lists used to stop
 * silently at 500; now they grow in pages and say when there's more.
 */
export function listLimit(params: SearchParamsRecord) {
  const requested = parsePositiveIntSearchParam(params.show, LIST_PAGE_SIZE);
  return Math.min(
    MAX_LIST_SIZE,
    Math.max(
      LIST_PAGE_SIZE,
      Math.ceil(requested / LIST_PAGE_SIZE) * LIST_PAGE_SIZE,
    ),
  );
}

/** "Show more" under a list that was cut at `limit` rows. */
export function ShowMoreLink({
  pathname,
  params,
  limit,
  shown,
}: {
  pathname: string;
  params: SearchParamsRecord;
  limit: number;
  shown: number;
}) {
  if (shown < limit || limit >= MAX_LIST_SIZE) return null;

  const next = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    const first = getSearchParamFirstValue(value);
    if (first !== undefined && key !== "show") next.set(key, first);
  }
  next.set("show", String(limit + LIST_PAGE_SIZE));

  return (
    <div className="flex flex-col items-center gap-2 py-4">
      <p className="text-xs text-muted-foreground">
        Showing the latest {shown.toLocaleString("en-IN")}
      </p>
      <Button asChild variant="outline" size="sm">
        <Link href={`${pathname}?${next.toString()}` as Route} scroll={false}>
          Show more
        </Link>
      </Button>
    </div>
  );
}
