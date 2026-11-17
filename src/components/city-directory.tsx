"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { marketingFont } from "@/components/marketing/marketing-ui";
import { FEATURED_CITY_LINKS, getCitySlug } from "@/lib/city-pages";
import { cn } from "@/lib/utils";
import { CITIES } from "@/zod/helpers";

const INITIAL_VISIBLE = 17;

const featuredSlugs = new Set<string>(
  FEATURED_CITY_LINKS.map((city) => city.slug),
);

// Featured markets first (in priority order), then every other city A–Z.
const CITY_LINKS = [
  ...FEATURED_CITY_LINKS.map((city) => ({
    slug: city.slug,
    label: city.label,
    subtitle: "Wedding & event photographers",
  })),
  ...CITIES.filter((city) => !featuredSlugs.has(getCitySlug(city))).map(
    (city) => ({
      slug: getCitySlug(city),
      label: city,
      subtitle: "Photographers",
    }),
  ),
];

export function CityDirectory() {
  const [isExpanded, setIsExpanded] = useState(false);
  const visibleCities = isExpanded
    ? CITY_LINKS
    : CITY_LINKS.slice(0, INITIAL_VISIBLE);

  return (
    <section className="bg-neutral-50 max-md:bg-transparent">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <h2
          className={cn(
            marketingFont,
            "text-2xl font-medium tracking-tight text-neutral-900 sm:text-4xl",
          )}
        >
          Photographers across India
        </h2>
        <p className="mt-2 text-sm text-neutral-600 sm:text-lg">
          Jump straight to verified photographers in your city.
        </p>

        <ul className="mt-6 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-slate-200 pt-6 sm:grid-cols-3 lg:grid-cols-6">
          {visibleCities.map((city) => (
            <li key={city.slug}>
              <Link
                href={`/photographers/${city.slug}`}
                className="group block text-sm"
              >
                <span className="block font-medium text-slate-900 group-hover:underline">
                  {city.label}
                </span>
                <span className="block text-slate-500">{city.subtitle}</span>
              </Link>
            </li>
          ))}

          {CITY_LINKS.length > INITIAL_VISIBLE ? (
            <li className="flex items-center">
              <button
                type="button"
                onClick={() => setIsExpanded((current) => !current)}
                aria-expanded={isExpanded}
                className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 hover:underline"
              >
                {isExpanded ? "Show less" : "Show more"}
                <ChevronDown
                  className={cn(
                    "size-4 transition-transform",
                    isExpanded && "rotate-180",
                  )}
                />
              </button>
            </li>
          ) : null}
        </ul>
      </div>
    </section>
  );
}
