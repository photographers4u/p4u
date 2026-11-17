import { marketingFont } from "@/components/marketing/marketing-ui";
import { cn } from "@/lib/utils";

/**
 * Home hero, typeset like the P4U Studio landing page: Inter, large medium
 * headline, roomy lead. Spacing is fixed (not viewport-based) so the gap down
 * to the search bar stays the same on every screen.
 */
export function PhotographersBrowserHero() {
  return (
    <div
      className={cn(marketingFont, "pt-4 pb-1 text-center sm:pt-8 lg:pt-16")}
    >
      <h1 className="mx-auto max-w-5xl text-4xl leading-[1.08] font-medium tracking-tight text-balance text-neutral-900 sm:text-5xl lg:text-6xl xl:text-[68px]">
        Find the photographer who sees your vision
      </h1>
      <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-neutral-600 sm:mt-6 sm:text-[22px]">
        Verified photographers across India for weddings, portraits, events and
        more.
      </p>
    </div>
  );
}
