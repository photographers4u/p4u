"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  type LocatedPlace,
  LocationUnavailableError,
  locateVisitor,
} from "@/lib/analytics/client";
import { CITIES } from "@/zod/helpers";

export type ListedCity = (typeof CITIES)[number];

/** Select item value for "Use my location" in city pickers. */
export const NEAR_ME_VALUE = "__near_me__";

const ALIASES: Record<string, ListedCity> = {
  bangalore: "Bengaluru",
  bengaluru: "Bengaluru",
  bombay: "Mumbai",
  greatermumbai: "Mumbai",
  allahabad: "Prayagraj",
  calcutta: "Kolkata",
  madras: "Chennai",
  cochin: "Kochi",
  ernakulam: "Kochi",
  calicut: "Kozhikode",
  trichur: "Thrissur",
  pimpri: "Pimpri-Chinchwad",
  chinchwad: "Pimpri-Chinchwad",
  durg: "Durg-Bhilai Nagar",
  bhilai: "Durg-Bhilai Nagar",
  bhilainagar: "Durg-Bhilai Nagar",
  chhatrapatisambhajinagar: "Aurangabad",
};

function normalise(value: string) {
  return value
    .toLowerCase()
    .replace(/\b(city|district|municipal corporation)\b/g, "")
    .replace(/[^a-z]/g, "");
}

const BY_NAME = new Map<string, ListedCity>(
  CITIES.map((city) => [normalise(city), city]),
);

/** The listed city a located place belongs to, if any. */
export function matchListedCity(place: LocatedPlace): ListedCity | null {
  for (const candidate of [place.city, place.locality]) {
    if (!candidate) continue;
    const key = normalise(candidate);
    const match = BY_NAME.get(key) ?? ALIASES[key];
    if (match) return match;
  }
  return null;
}

/**
 * "Use my location": asks the browser for the visitor's position, finds the
 * listed city it is in and hands it to `onCity`. Explains with a toast when
 * the city isn't listed or location is unavailable.
 */
export function useLocateCity(onCity: (city: ListedCity) => void) {
  const [isLocating, setIsLocating] = useState(false);

  async function locate() {
    if (isLocating) return;
    setIsLocating(true);
    try {
      const place = await locateVisitor();
      const city = matchListedCity(place);
      if (city) {
        onCity(city);
        toast.success(
          place.locality
            ? `Showing photographers in ${city} (near ${place.locality})`
            : `Showing photographers in ${city}`,
        );
      } else if (place.city) {
        toast(`We don't list photographers in ${place.city} yet`, {
          description: "Pick a nearby city from the list instead.",
        });
      } else {
        toast.error("Couldn't work out your city. Please pick one instead.");
      }
    } catch (error) {
      const reason =
        error instanceof LocationUnavailableError ? error.reason : "failed";
      toast.error(
        reason === "denied"
          ? "Location access is blocked. Allow it in your browser settings, or pick a city."
          : reason === "unsupported"
            ? "Your browser can't share its location. Please pick a city."
            : "Couldn't get your location. Try again or pick a city.",
      );
    } finally {
      setIsLocating(false);
    }
  }

  return { locate, isLocating };
}
