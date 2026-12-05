import { marketingFont } from "@/components/marketing/marketing-ui";
import { cn } from "@/lib/utils";

/**
 * Home hero: the headline and subcopy above the search bar, on the page's
 * plain white background.
 */
export function PhotographersBrowserHero() {
  return (
    <div
      className={cn(
        marketingFont,
        "relative pt-6 pb-1 text-center sm:pt-10 lg:pt-6 xl:pt-8",
      )}
    >
      <h1 className="mx-auto max-w-5xl text-[34px] leading-[1.08] font-medium tracking-tight text-balance text-slate-900 sm:text-5xl 2xl:text-[56px]">
        Find the photographer who sees your vision
      </h1>
      <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-slate-600 sm:mt-6 sm:text-[22px]">
        Verified photographers across India for weddings, portraits, events and
        more.
      </p>
      <div className="h-6 sm:h-8 lg:h-10" />
    </div>
  );
}
