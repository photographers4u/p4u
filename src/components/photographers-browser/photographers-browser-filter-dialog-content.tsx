import { LocateFixed } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { NEAR_ME_VALUE, useLocateCity } from "@/hooks/use-locate-city";
import { formatPhotographerExperience } from "@/lib/photographer-presentation";
import {
  formatPublicPhotographerBudget,
  PUBLIC_PHOTOGRAPHER_BUDGETS,
  type PublicPhotographerBudget,
} from "@/lib/public-photographer-explore";
import type { SpecialityFilterOption } from "@/server/services/speciality";
import { CITIES, EXPERIENCE_YEARS } from "@/zod/helpers";
import type {
  PhotographersBrowserDialogFilters,
  SetPhotographersBrowserDialogFilters,
} from "./photographers-browser-types";

const ALL_FILTER_VALUE = "__all__";

export function PhotographersBrowserFilterDialogContent({
  availableSpecialities,
  dialogFilters,
  setDialogFilters,
  specialityLabelMap,
  toggleSpeciality,
}: {
  availableSpecialities: SpecialityFilterOption[];
  dialogFilters: PhotographersBrowserDialogFilters;
  setDialogFilters: SetPhotographersBrowserDialogFilters;
  specialityLabelMap: Map<string, string>;
  toggleSpeciality: (specialitySlug: string) => void;
}) {
  const { locate, isLocating } = useLocateCity((city) =>
    setDialogFilters((current) => ({ ...current, location: city })),
  );

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-900">Experience</p>
            <p className="text-sm leading-6 text-slate-600">
              Narrow the list by how long a photographer has been working
              professionally.
            </p>
          </div>

          <Select
            value={dialogFilters.experience ?? ALL_FILTER_VALUE}
            onValueChange={(value) => {
              setDialogFilters((current) => ({
                ...current,
                experience:
                  value === ALL_FILTER_VALUE
                    ? null
                    : (value as (typeof EXPERIENCE_YEARS)[number]),
              }));
            }}
          >
            <SelectTrigger className="h-11! w-full rounded-lg! border-slate-300 bg-white px-4 shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER_VALUE}>Any experience</SelectItem>
              {EXPERIENCE_YEARS.map((year) => (
                <SelectItem key={year} value={year}>
                  {formatPhotographerExperience(year)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </section>

        <section className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-900">Location</p>
            <p className="text-sm leading-6 text-slate-600">
              Focus on one city when you already know where the shoot needs to
              happen.
            </p>
          </div>

          <Select
            value={dialogFilters.location ?? ALL_FILTER_VALUE}
            disabled={isLocating}
            onValueChange={(value) => {
              if (value === NEAR_ME_VALUE) {
                void locate();
                return;
              }
              setDialogFilters((current) => ({
                ...current,
                location:
                  value === ALL_FILTER_VALUE
                    ? null
                    : (value as (typeof CITIES)[number]),
              }));
            }}
          >
            <SelectTrigger className="h-11! w-full rounded-lg! border-slate-300 bg-white px-4 shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NEAR_ME_VALUE}>
                <span className="flex items-center gap-2 font-medium text-primary">
                  <LocateFixed className="size-4" aria-hidden />
                  {isLocating ? "Finding your city…" : "Use my location"}
                </span>
              </SelectItem>
              <SelectItem value={ALL_FILTER_VALUE}>Any location</SelectItem>
              {CITIES.map((city) => (
                <SelectItem key={city} value={city}>
                  {city}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </section>
      </div>

      <div className="grid gap-5 border-t border-slate-200 pt-5 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-900">Budget</p>
            <p className="text-sm leading-6 text-slate-600">
              Starting price for a shoot, so you only see photographers you can
              afford.
            </p>
          </div>
          <Select
            value={dialogFilters.budget ?? ALL_FILTER_VALUE}
            onValueChange={(value) => {
              setDialogFilters((current) => ({
                ...current,
                budget:
                  value === ALL_FILTER_VALUE
                    ? null
                    : (value as PublicPhotographerBudget),
              }));
            }}
          >
            <SelectTrigger className="h-11! w-full rounded-lg! border-slate-300 bg-white px-4 shadow-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_FILTER_VALUE}>Any budget</SelectItem>
              {PUBLIC_PHOTOGRAPHER_BUDGETS.map((budget) => (
                <SelectItem key={budget} value={budget}>
                  {formatPublicPhotographerBudget(budget)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </section>

        <section className="space-y-3">
          <div className="space-y-1">
            <label
              htmlFor="explore-filter-date"
              className="text-sm font-medium text-slate-900"
            >
              Event date
            </label>
            <p className="text-sm leading-6 text-slate-600">
              Hide photographers who've marked themselves booked that day.
            </p>
          </div>
          <div className="flex gap-2">
            <Input
              id="explore-filter-date"
              type="date"
              min={new Date(Date.now() + 5.5 * 3600e3)
                .toISOString()
                .slice(0, 10)}
              value={dialogFilters.date ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                setDialogFilters((current) => ({
                  ...current,
                  date: value || null,
                }));
              }}
              className="h-11 rounded-lg border-slate-300 bg-white"
            />
            {dialogFilters.date ? (
              <Button
                type="button"
                variant="ghost"
                className="h-11"
                onClick={() =>
                  setDialogFilters((current) => ({ ...current, date: null }))
                }
              >
                Clear
              </Button>
            ) : null}
          </div>
        </section>
      </div>

      <section className="space-y-4 border-t border-slate-200 pt-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-900">Specialities</p>
            <p className="max-w-2xl text-sm leading-6 text-slate-600">
              Pick one or more specialties to surface photographers that already
              work in your category.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-sm text-slate-500">
              {dialogFilters.specialities.length} selected
            </span>
            <button
              type="button"
              onClick={() => {
                setDialogFilters({
                  budget: null,
                  date: null,
                  experience: null,
                  location: null,
                  specialities: [],
                });
              }}
              className="text-sm font-medium text-slate-600 transition-colors hover:text-slate-900"
            >
              Clear all
            </button>
          </div>
        </div>

        {dialogFilters.specialities.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {dialogFilters.specialities.map((specialitySlug) => (
              <Badge
                key={specialitySlug}
                variant="outline"
                className="h-8 rounded-full border-slate-300 bg-white px-3 text-xs text-slate-700"
              >
                {specialityLabelMap.get(specialitySlug) ?? specialitySlug}
              </Badge>
            ))}
          </div>
        ) : null}

        <div className="max-h-[44vh] overflow-y-auto border border-slate-200 p-3 sm:p-4">
          <div className="flex flex-wrap gap-2.5">
            {availableSpecialities.map((speciality) => {
              const isSelected = dialogFilters.specialities.includes(
                speciality.slug,
              );

              return (
                <Button
                  key={speciality.slug}
                  type="button"
                  variant={isSelected ? "default" : "outline"}
                  size="sm"
                  onClick={() => toggleSpeciality(speciality.slug)}
                  className="h-9! rounded-full px-3.5"
                >
                  {speciality.name}
                </Button>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
