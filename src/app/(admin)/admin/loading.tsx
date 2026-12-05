import { Skeleton } from "@/components/ui/skeleton";

/**
 * Shown inside the admin shell while a page's data loads, so the sidebar
 * stays put and the page never flashes blank.
 */
export default function AdminLoading() {
  return (
    <output className="block space-y-6" aria-busy="true" aria-label="Loading">
      <div className="space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-8 w-64" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholders
            key={index}
            className="h-32 rounded-lg"
          />
        ))}
      </div>
      <Skeleton className="h-80 rounded-lg" />
    </output>
  );
}
